// The screenshot scenes behind ?shot=start|play|goal|end. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered
// by a simple autopilot that plays as the human would: chase the ball, dribble
// at the goal and shoot in range. The same seed always gives the same frame.
//
// - start: the title screen over a jogging backdrop.
// - play: mid-match, about 30 seconds in, both teams in the flow.
// - goal: played until Azure score, then frozen on the goal banner.
// - end: the whole 90 seconds, ending on the full-time panel.
import { FIELD, STEP } from './config.js';
import { EVENT_GOAL_HOME, EVENT_OVER } from './world.js';
import { SCREEN_GOAL, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 4;
const PLAY_SECONDS = 30;
const GOAL_LIMIT_SECONDS = 75;

function autopilot(state) {
  const me = state.players.find((p) => p.isYou);
  const ball = state.ball;
  const goalX = FIELD.right;
  const goalY = (300 + 420) / 2;
  let mx = 0; let my = 0; let shoot = false; let pass = false;
  if (ball.owner === me) {
    const dGoal = Math.hypot(goalX - me.x, goalY - me.y);
    // Dribble in close and in front of goal, then pick a corner: shooting
    // from far out, or from a tight angle on the goal line, just feeds the
    // save-rebound loop. If a defender is on your back, lay it off instead.
    let crowded = false;
    for (const foe of state.players) {
      if (foe.team !== 'home' && Math.hypot(foe.x - me.x, foe.y - me.y) < 55) crowded = true;
    }
    if (crowded && dGoal > 200) { pass = true; mx = 1; my = 0; }
    else if (dGoal < 180 && Math.abs(me.y - goalY) < 110) { shoot = true; mx = 1; my = me.y > goalY ? -1 : 1; }
    else if (Math.abs(me.y - goalY) >= 110) { mx = 0; my = goalY > me.y ? 1 : -1; }
    else { mx = goalX > me.x ? 1 : -1; my = goalY > me.y ? 0.5 : -0.5; }
  } else if (ball.owner && ball.owner.team === 'home') {
    // Get open ahead of the ball carrier.
    mx = ball.x < 900 ? 1 : 0; my = ball.y > 360 ? -0.6 : 0.6;
  } else {
    const tx = ball.owner ? ball.owner.x : ball.x;
    const ty = ball.owner ? ball.owner.y : ball.y;
    mx = tx > me.x + 8 ? 1 : tx < me.x - 8 ? -1 : 0;
    my = ty > me.y + 8 ? 1 : ty < me.y - 8 ? -1 : 0;
  }
  return { mx, my, shoot, pass, sprint: ball.owner === me };
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'goal') {
    for (let i = 0; i < GOAL_LIMIT_SECONDS / STEP; i += 1) {
      const events = world.step(STEP, autopilot(world.state), false);
      if (events & EVENT_GOAL_HOME) return { screen: SCREEN_GOAL, best: 0 };
      if (events & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    for (let i = 0; i < 90 / STEP; i += 1) {
      if (world.step(STEP, autopilot(world.state), false) & EVENT_OVER) break;
    }
    return { screen: SCREEN_OVER, best: world.state.home > world.state.away ? 'WIN' : 'DRAW' };
  }
  if (name === 'play') {
    for (let i = 0; i < PLAY_SECONDS / STEP; i += 1) {
      if (world.step(STEP, autopilot(world.state), false) & EVENT_OVER) break;
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  for (let i = 0; i < START_SECONDS / STEP; i += 1) world.step(STEP, { mx: 0, my: 0, shoot: false, pass: false, sprint: false }, true);
  return { screen: SCREEN_TITLE, best: 0 };
}
