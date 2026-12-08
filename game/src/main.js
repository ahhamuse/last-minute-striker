// Boot and the one loop for Last-Minute Striker: input is read every frame,
// the world advances in fixed 1/60 s steps (several in a slow frame, none in
// a fast one), and the renderer paints what is there. The game moves between
// five screens: title, play, goal banner, paused and full time.
//
// ?seed=N fixes the random pattern. ?shot=start|play|goal|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, BEST_SCORE_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createAudio } from './audio.js';
import {
  createWorld, EVENT_GOAL_AWAY, EVENT_GOAL_HOME, EVENT_KICK, EVENT_OVER, EVENT_SAVE, EVENT_TACKLE,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput,
} from './input.js';
import { createRenderer, SCREEN_GOAL, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try { return window.localStorage.getItem(BEST_KEY) ?? ''; } catch { return ''; }
}
function readBestScore() {
  try { return Number.parseInt(window.localStorage.getItem(BEST_SCORE_KEY) ?? '0', 10) || 0; } catch { return 0; }
}
function saveBest(value, score) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
    window.localStorage.setItem(BEST_SCORE_KEY, String(score));
  } catch { /* Storage can be off: the best result then lasts this visit only. */ }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let bestScore = readBestScore();
  let accumulator = 0;
  let last = performance.now();
  let goalBannerUntil = 0;

  function announce(message) { status.textContent = message; }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    audio.whistle(false);
    announce('Kick off. You are Azure FC number 9, attacking the right goal.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const result = world.state.home > world.state.away ? 'WIN' : world.state.home < world.state.away ? 'LOSS' : 'DRAW';
    const score = world.state.home * 10 - world.state.away * 3 + world.state.shotsHome;
    if (score > bestScore) { bestScore = score; best = result; saveBest(best, bestScore); }
    audio.whistle(true);
    announce(`Full time. Azure ${world.state.home}, Crimson ${world.state.away}. ${result}.`);
  }

  // Returns true when a match has just kicked off, so the frame does not
  // also spend that same press as a shot from the centre spot.
  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    // Space shoots in play but starts the match on the title / full-time
    // screens, as the panel promises; Enter does the same.
    if (actions & (ACTION_CONFIRM | ACTION_SHOOT) && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      return true;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return false;
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { mx: 0, my: 0, shoot: false, pass: false, sprint: false }, true);
      return;
    }
    if (screen === SCREEN_GOAL) {
      if (performance.now() > goalBannerUntil) screen = SCREEN_PLAY;
      return;
    }
    const vector = input.vector();
    const events = world.step(STEP, {
      mx: vector.x, my: vector.y,
      shoot: !!(actions & ACTION_SHOOT),
      pass: !!(actions & ACTION_PASS),
      sprint: input.sprinting(),
    }, false);
    if (events & EVENT_KICK) audio.kick();
    if (events & EVENT_TACKLE) audio.tackle();
    if (events & EVENT_SAVE) audio.save();
    if (events & EVENT_GOAL_HOME) {
      screen = SCREEN_GOAL;
      goalBannerUntil = performance.now() + 2600;
      audio.goal();
      announce(`Goal! Azure ${world.state.home}, Crimson ${world.state.away}.`);
    } else if (events & EVENT_GOAL_AWAY) {
      screen = SCREEN_GOAL;
      goalBannerUntil = performance.now() + 2600;
      audio.whistle(false);
      announce(`Crimson score. Azure ${world.state.home}, Crimson ${world.state.away}.`);
    }
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // Take the one-shot presses once per frame and share them: handleActions
    // spends confirm/pause/mute, step() spends shoot/pass on the same frame.
    // A press that just kicked the match off is spent already, never as a shot.
    const actions = input.takeActions();
    const justStarted = handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_GOAL) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_GOAL)) {
        step(justStarted ? 0 : actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Last-Minute Striker. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
