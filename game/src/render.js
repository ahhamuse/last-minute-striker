// Drawing only: the world's state and the current screen in, pixels out.
// The 1280x720 pitch is scaled to fit the window and centred, the margin
// filled with the backdrop colour. Striped grass, white pitch lines, two
// goals, numbered shirt circles for the players, a shadowed ball, and a HUD
// with the score, the match clock and the sprint stamina bar.
import { BALL, FIELD, FONT, GOAL, MATCH_SECONDS, PALETTE, PLAYER, TEAMS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_GOAL = 'goal';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const CX = (FIELD.left + FIELD.right) / 2;
const CY = (FIELD.top + FIELD.bottom) / 2;

function cachedLabel(prefix) {
  let value = -1;
  let text = '';
  return function label(next) {
    if (next !== value) { value = next; text = prefix + next; }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const clockLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width; canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align) {
    if (!fonts.has(size)) fonts.set(size, `${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawPitch() {
    // Mown stripes.
    const stripeW = (FIELD.right - FIELD.left) / 10;
    for (let i = 0; i < 10; i += 1) {
      context.fillStyle = i % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(FIELD.left + i * stripeW, FIELD.top, stripeW + 1, FIELD.bottom - FIELD.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 3;
    context.strokeRect(FIELD.left, FIELD.top, FIELD.right - FIELD.left, FIELD.bottom - FIELD.top);
    // Halfway line and centre circle + spot.
    context.beginPath();
    context.moveTo(CX, FIELD.top); context.lineTo(CX, FIELD.bottom); context.stroke();
    context.beginPath();
    context.arc(CX, CY, 78, 0, Math.PI * 2); context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath(); context.arc(CX, CY, 4, 0, Math.PI * 2); context.fill();
    // Penalty boxes and arcs, both ends.
    for (const side of [-1, 1]) {
      const boxX = side < 0 ? FIELD.left : FIELD.right - 168;
      context.strokeRect(boxX, CY - 150, 168, 300);
      const sixX = side < 0 ? FIELD.left : FIELD.right - 72;
      context.strokeRect(sixX, CY - 78, 72, 156);
      context.beginPath();
      context.arc(side < 0 ? FIELD.left + 168 : FIELD.right - 168, CY, 4, 0, Math.PI * 2);
      context.fill();
    }
    // Goals: white frames sticking out past each end line.
    for (const side of [-1, 1]) {
      const gx = side < 0 ? FIELD.left - GOAL.depth : FIELD.right;
      context.strokeStyle = '#ffffff';
      context.lineWidth = 5;
      context.strokeRect(gx, GOAL.top, GOAL.depth, GOAL.bottom - GOAL.top);
      context.strokeStyle = PALETTE.line;
      context.lineWidth = 3;
      // Net mesh, a few cross lines.
      context.beginPath();
      for (let y = GOAL.top + 20; y < GOAL.bottom; y += 20) {
        context.moveTo(gx, y); context.lineTo(gx + GOAL.depth, y);
      }
      context.stroke();
    }
  }

  function drawPlayers(state) {
    // Sort by y so nearer players paint over farther ones.
    const order = [...state.players].sort((a, b) => a.y - b.y);
    for (const p of order) {
      const team = p.team === 'home' ? TEAMS.home : TEAMS.away;
      // Shadow.
      context.fillStyle = 'rgba(0,0,0,0.25)';
      context.beginPath(); context.ellipse(p.x + 3, p.y + PLAYER.radius - 2, PLAYER.radius, 6, 0, 0, Math.PI * 2); context.fill();
      // Shirt circle with a dark rim; you get a gold ring and a marker.
      context.fillStyle = team.color;
      context.beginPath(); context.arc(p.x, p.y, PLAYER.radius, 0, Math.PI * 2); context.fill();
      context.strokeStyle = p.isYou ? PALETTE.gold : team.dark;
      context.lineWidth = p.isYou ? 4 : 2;
      context.stroke();
      text(String(p.number), p.x, p.y + 6, 17, team.kit, 'center');
      if (p.isYou) {
        // The marker sits above the player, unless he is near the top of the
        // pitch, where it would collide with the scoreboard: then it goes below.
        const above = p.y > FIELD.top + 64;
        const labelY = above ? p.y - PLAYER.radius - 10 : p.y + PLAYER.radius + 22;
        const tipY = above ? p.y - PLAYER.radius - 16 : p.y + PLAYER.radius + 8;
        const baseY = above ? p.y - PLAYER.radius - 26 : p.y + PLAYER.radius + 18;
        text('YOU', p.x, labelY, 15, PALETTE.gold, 'center');
        context.fillStyle = PALETTE.gold;
        context.beginPath();
        context.moveTo(p.x - 7, baseY);
        context.lineTo(p.x + 7, baseY);
        context.lineTo(p.x, tipY);
        context.closePath(); context.fill();
      }
    }
  }

  function drawBall(state) {
    const b = state.ball;
    context.fillStyle = 'rgba(0,0,0,0.3)';
    context.beginPath(); context.ellipse(b.x + 4, b.y + BALL.radius + 2, BALL.radius, 4, 0, 0, Math.PI * 2); context.fill();
    context.fillStyle = PALETTE.ball;
    context.beginPath(); context.arc(b.x, b.y, BALL.radius, 0, Math.PI * 2); context.fill();
    context.strokeStyle = '#222';
    context.lineWidth = 1.5;
    context.beginPath(); context.arc(b.x, b.y, BALL.radius, 0, Math.PI * 2); context.stroke();
    context.fillStyle = '#222';
    context.beginPath(); context.arc(b.x - 2, b.y - 1, 2.5, 0, Math.PI * 2); context.fill();
    context.beginPath(); context.arc(b.x + 4, b.y + 3, 2, 0, Math.PI * 2); context.fill();
  }

  function drawHud(state, best) {
    const minute = Math.min(90, Math.floor((state.elapsed / MATCH_SECONDS) * 90));
    const second = Math.floor(((state.elapsed / MATCH_SECONDS) * 90 % 1) * 60);
    const clock = `${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')}`;
    // Scoreboard bar.
    context.fillStyle = 'rgba(10,20,16,0.82)';
    context.fillRect(FIELD.left, 8, FIELD.right - FIELD.left, 58);
    context.textBaseline = 'alphabetic';
    text('AZU', FIELD.left + 30, 46, 26, TEAMS.home.color, 'left');
    text(`${state.home} - ${state.away}`, CX, 48, 34, PALETTE.text, 'center');
    text('CRI', FIELD.right - 30, 46, 26, TEAMS.away.color, 'right');
    text(clockLabel(clock), CX, 22, 15, PALETTE.muted, 'center');
    text(`Shots ${state.shotsHome}-${state.shotsAway}`, FIELD.left + 30, 22, 14, PALETTE.muted, 'left');
    text(best ? `Best ${best}` : 'First match', FIELD.right - 30, 22, 14, PALETTE.muted, 'right');
    // Stamina bar under the scoreboard, left side.
    const me = state.players.find((p) => p.isYou);
    if (me) {
      context.fillStyle = 'rgba(255,255,255,0.18)';
      context.fillRect(FIELD.left + 30, 72, 150, 8);
      context.fillStyle = me.stamina > 30 ? PALETTE.gold : '#e0393e';
      context.fillRect(FIELD.left + 30, 72, 150 * (me.stamina / PLAYER.staminaMax), 8);
      text('SPRINT (Shift)', FIELD.left + 188, 80, 13, PALETTE.muted, 'left');
    }
    text('Move WASD / arrows   •   Space shoot   •   X pass   •   P pause   •   M mute', CX, FIELD.height - 12, 14, 'rgba(255,255,255,0.65)', 'center');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.gold, 'center');
  }

  function resultLines(state) {
    if (state.home > state.away) return ['You beat Crimson FC. The golden boot is yours.', `Final score ${state.home} - ${state.away}   •   Shots ${state.shotsHome}-${state.shotsAway}`];
    if (state.home < state.away) return ['Crimson FC take it this time. Run it back.', `Final score ${state.home} - ${state.away}   •   Shots ${state.shotsHome}-${state.shotsAway}`];
    return ['A draw — honours even at full time.', `Final score ${state.home} - ${state.away}   •   Shots ${state.shotsHome}-${state.shotsAway}`];
  }

  /** Paint one frame: the pitch, the players and ball, then the HUD or a panel. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawPitch();
    drawPlayers(state);
    drawBall(state);
    if (screen === SCREEN_TITLE) {
      drawPanel('LAST-MINUTE STRIKER', [
        'You are Azure FC\'s #9. Ninety seconds. One golden boot.',
        'Dribble past Crimson FC, pass with X, shoot with Space.',
        'Aim your shot up or down with W / S as you shoot.',
        'Sprint with Shift — but watch the stamina bar.',
        best ? `Best result so far: ${best}` : '',
      ], 'Press Space or click to kick off');
      return;
    }
    drawHud(state, best);
    if (screen === SCREEN_GOAL) {
      const scorer = state.lastGoal === 'home' ? 'GOAL! Azure FC score!' : 'Crimson FC score.';
      text(scorer, CX, 200, 54, state.lastGoal === 'home' ? PALETTE.gold : '#ff8a8a', 'center');
      text(`${state.home} - ${state.away}`, CX, 256, 34, PALETTE.text, 'center');
    } else if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The match will wait for you.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const title = state.home > state.away ? 'FULL TIME — YOU WIN!' : state.home < state.away ? 'FULL TIME — YOU LOSE' : 'FULL TIME — DRAW';
      drawPanel(title, resultLines(state), 'Press Space or click to play again');
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
