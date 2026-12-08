// The game's rules and state, with no drawing and no browser in it: a 4v4
// soccer match on a horizontal pitch. You are Azure FC's #9 striker; the
// other seven players are AI. step() advances one fixed step and returns what
// happened as bit flags, so the caller can react without the world knowing
// about screens or sound. Nothing here allocates after createWorld returns.
import { BALL, FIELD, GOAL, MATCH_SECONDS, PLAYER } from './config.js';

export const EVENT_KICK = 1;
export const EVENT_GOAL_HOME = 2;
export const EVENT_GOAL_AWAY = 4;
export const EVENT_TACKLE = 8;
export const EVENT_SAVE = 16;
export const EVENT_OVER = 32;

const CX = (FIELD.left + FIELD.right) / 2;
const CY = (FIELD.top + FIELD.bottom) / 2;
const GOAL_CY = (GOAL.top + GOAL.bottom) / 2;

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function dist(ax, ay, bx, by) { const dx = ax - bx; const dy = ay - by; return Math.sqrt(dx * dx + dy * dy); }

function makePlayer(team, number, role, x, y, isYou) {
  return {
    team, number, role, x, y, vx: 0, vy: 0, homeX: x, homeY: y,
    isYou: !!isYou, stamina: PLAYER.staminaMax, shootCooldown: 0,
    steal: 0, kickCooldown: 0,
  };
}

export function createWorld(random) {
  const players = [
    makePlayer('home', 1, 'gk', FIELD.left + 34, CY, false),
    makePlayer('home', 4, 'df', FIELD.left + 300, CY - 130, false),
    makePlayer('home', 8, 'mf', CX - 180, CY + 110, false),
    makePlayer('home', 9, 'st', CX - 60, CY - 40, true),
    makePlayer('away', 1, 'gk', FIELD.right - 34, CY, false),
    makePlayer('away', 5, 'df', FIELD.right - 300, CY + 130, false),
    makePlayer('away', 7, 'mf', CX + 180, CY - 110, false),
    makePlayer('away', 10, 'fw', CX + 60, CY + 40, false),
  ];
  const ball = { x: CX, y: CY, vx: 0, vy: 0, owner: null, lastTouch: 'home' };
  const state = {
    players, ball, home: 0, away: 0, elapsed: 0,
    goalTimer: 0, lastGoal: null, shotsHome: 0, shotsAway: 0,
    tackles: 0, saves: 0, kickoffTeam: 'home',
  };

  function you() { return players[3]; }

  function kickoff(team) {
    state.kickoffTeam = team;
    for (const p of players) { p.x = p.homeX; p.y = p.homeY; p.vx = 0; p.vy = 0; p.steal = 0; }
    // The kicking team's striker starts on the ball; the other striker waits off-centre.
    const kicker = team === 'home' ? players[3] : players[7];
    kicker.x = CX - (team === 'home' ? 26 : -26);
    kicker.y = CY;
    ball.x = CX; ball.y = CY; ball.vx = 0; ball.vy = 0;
    ball.owner = kicker; ball.lastTouch = team;
    state.goalTimer = 0; state.lastGoal = null;
  }

  function reset() {
    state.home = 0; state.away = 0; state.elapsed = 0;
    state.shotsHome = 0; state.shotsAway = 0; state.tackles = 0; state.saves = 0;
    kickoff('home');
  }

  function goalTargetX(p) { return p.team === 'home' ? FIELD.right : FIELD.left; }
  function goalTargetY(p, aim) {
    return clamp(GOAL_CY + (aim || 0) * 52 + (random() - 0.5) * 24, GOAL.top + 8, GOAL.bottom - 8);
  }

  function shoot(p, aim) {
    if (p.shootCooldown > 0) return 0;
    p.shootCooldown = BALL.shootCooldown;
    const tx = goalTargetX(p);
    const ty = goalTargetY(p, aim);
    const dx = tx - ball.x; const dy = ty - ball.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    ball.vx = (dx / len) * BALL.shootSpeed;
    ball.vy = (dy / len) * BALL.shootSpeed;
    ball.owner = null; ball.lastTouch = p.team;
    if (p.team === 'home') state.shotsHome += 1; else state.shotsAway += 1;
    return EVENT_KICK;
  }

  function passBall(p) {
    // Pass to the most advanced outfield teammate who is not marked too
    // tightly. Never pass back to the goalkeeper: that is how attacks die.
    let best = null; let bestScore = -1e9;
    for (const mate of players) {
      if (mate.team !== p.team || mate === p || mate.role === 'gk') continue;
      const forward = p.team === 'home' ? mate.x - p.x : p.x - mate.x;
      let nearestFoe = 1e9;
      for (const foe of players) {
        if (foe.team === p.team) continue;
        nearestFoe = Math.min(nearestFoe, dist(mate.x, mate.y, foe.x, foe.y));
      }
      const score = forward * 1.4 + nearestFoe;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    if (!best) return 0;
    const dx = best.x - ball.x; const dy = best.y - ball.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    ball.vx = (dx / len) * BALL.passSpeed;
    ball.vy = (dy / len) * BALL.passSpeed;
    ball.owner = null; ball.lastTouch = p.team;
    return EVENT_KICK;
  }

  function movePlayer(p, tx, ty, dt, speed) {
    const dx = tx - p.x; const dy = ty - p.y;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 6) { p.vx *= 0.8; p.vy *= 0.8; return; }
    // Steer straight at the target at the given speed. (An earlier version
    // tried to accelerate toward it and capped every AI player at ~38 px/s,
    // so the whole AI team crawled while the human ran at 250.)
    p.vx = (dx / len) * speed; p.vy = (dy / len) * speed;
  }

  function supportSpot(p) {
    // Formation spot, pulled a little toward the ball so the team shifts as a unit.
    const shift = clamp((ball.x - CX) / CX, -1, 1) * 90;
    const shiftY = clamp((ball.y - CY) / CY, -1, 1) * 40;
    return { x: clamp(p.homeX + shift, FIELD.left + 20, FIELD.right - 20), y: clamp(p.homeY + shiftY, FIELD.top + 20, FIELD.bottom - 20) };
  }

  function aiMove(p, dt) {
    const ballOwner = ball.owner;
    const myGoalX = p.team === 'home' ? FIELD.left : FIELD.right;
    const foeGoalX = p.team === 'home' ? FIELD.right : FIELD.left;
    if (p.role === 'gk') {
      // Hold the line near the centre of the mouth, shading only a little
      // toward the ball: a keeper who tracked the ball perfectly would save
      // everything, and a well-placed corner shot must be able to beat him.
      // He rushes out only for a close loose ball.
      const guardX = myGoalX + (p.team === 'home' ? 30 : -30);
      const ty = GOAL_CY + clamp(ball.y - GOAL_CY, -48, 48) * 0.7;
      // A shot in flight is faster than a keeper's dive: he moves at about
      // half pace while a fast ball is travelling, so a corner-placed shot
      // can still beat him, but a central one usually does not.
      const ballSpeed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
      const guardSpeed = ballSpeed > 400 ? PLAYER.speed * 0.7 : PLAYER.speed * 0.7;
      // Rush out only for a slow loose ball: charging at a shot in flight
      // would let the keeper smother every attempt.
      if (!ballOwner && ballSpeed < 300 && dist(ball.x, ball.y, p.x, p.y) < 110) movePlayer(p, ball.x, ball.y, dt, PLAYER.speed * 0.95);
      else movePlayer(p, guardX, ty, dt, guardSpeed);
      return;
    }
    if (ballOwner === p) {
      // Dribble at the goal; shoot once in range and in front of it, pass if
      // a defender is on top of you. A shot from the goal line at a tight
      // angle is wasted, so first work back toward the centre.
      const dGoal = dist(p.x, p.y, foeGoalX, GOAL_CY);
      if (dGoal < 270 && Math.abs(p.y - GOAL_CY) < 130 && random() < dt * 1.6) { shoot(p, (random() - 0.5) * 1.6); return; }
      if (Math.abs(p.y - GOAL_CY) >= 130) { movePlayer(p, p.x + (foeGoalX > p.x ? 40 : -40), GOAL_CY, dt, PLAYER.speed * 0.92); return; }
      if (dGoal > 420) {
        // Look for a pass when crowded: a nearby foe makes a pass likely.
        let crowded = false;
        for (const foe of players) if (foe.team !== p.team && dist(foe.x, foe.y, p.x, p.y) < 52) crowded = true;
        if (crowded && random() < dt * 2.2) { passBall(p); return; }
      }
      movePlayer(p, foeGoalX, GOAL_CY + (p.y > CY ? -30 : 30), dt, PLAYER.speed * 0.98);
      return;
    }
    if (ballOwner && ballOwner.team === p.team) {
      const spot = supportSpot(p);
      movePlayer(p, spot.x, spot.y, dt, PLAYER.speed * 0.85);
      return;
    }
    if (ballOwner && ballOwner.team !== p.team) {
      // Closest outfield player presses; the rest drop goal-side.
      let closest = null; let closestD = 1e9;
      for (const mate of players) {
        if (mate.team !== p.team || mate.role === 'gk') continue;
        const d = dist(mate.x, mate.y, ballOwner.x, ballOwner.y);
        if (d < closestD) { closestD = d; closest = mate; }
      }
      if (closest === p) movePlayer(p, ballOwner.x, ballOwner.y, dt, PLAYER.speed * 0.98);
      else {
        // The rest hold their shape goal-side instead of crowding the
        // carrier: a gang tackle every time would kill every attack.
        const spot = supportSpot(p);
        movePlayer(p, spot.x, spot.y, dt, PLAYER.speed * 0.8);
      }
      return;
    }
    // Loose ball: nearest chases, the rest hold shape.
    let closest = null; let closestD = 1e9;
    for (const mate of players) {
      if (mate.team !== p.team || mate.role === 'gk') continue;
      const d = dist(mate.x, mate.y, ball.x, ball.y);
      if (d < closestD) { closestD = d; closest = mate; }
    }
    if (closest === p) movePlayer(p, ball.x, ball.y, dt, PLAYER.speed * 0.98);
    else { const spot = supportSpot(p); movePlayer(p, spot.x, spot.y, dt, PLAYER.speed * 0.8); }
  }

  function step(dt, input, harmless) {
    let events = 0;
    if (state.goalTimer > 0) {
      // The clock keeps running through a goal celebration.
      state.elapsed += dt;
      if (state.elapsed >= MATCH_SECONDS) return EVENT_OVER;
      state.goalTimer -= dt;
      if (state.goalTimer <= 0) kickoff(state.lastGoal === 'home' ? 'away' : 'home');
      return 0;
    }
    if (harmless) {
      // Title-screen backdrop: everyone jogs to their spot, ball parked at centre.
      for (const p of players) { const s = supportSpot(p); movePlayer(p, s.x, s.y, dt, PLAYER.speed * 0.35); p.x += p.vx * dt; p.y += p.vy * dt; }
      ball.x = CX; ball.y = CY; ball.vx = 0; ball.vy = 0; ball.owner = null;
      return 0;
    }
    state.elapsed += dt;
    if (state.elapsed >= MATCH_SECONDS) return EVENT_OVER;

    const me = you();
    // --- the human player ---
    const mx = input.mx || 0; const my = input.my || 0;
    const mag = Math.sqrt(mx * mx + my * my);
    const sprinting = input.sprint && me.stamina > 1 && mag > 0.1;
    if (sprinting) me.stamina = Math.max(0, me.stamina - PLAYER.staminaDrain * dt);
    else me.stamina = Math.min(PLAYER.staminaMax, me.stamina + PLAYER.staminaRegen * dt);
    const mySpeed = sprinting ? PLAYER.sprintSpeed : PLAYER.speed;
    if (mag > 0.1) {
      me.vx = (mx / mag) * mySpeed; me.vy = (my / mag) * mySpeed;
    } else { me.vx *= 0.75; me.vy *= 0.75; }
    if (me.shootCooldown > 0) me.shootCooldown -= dt;

    // --- AI ---
    for (const p of players) {
      if (p.isYou) continue;
      if (p.shootCooldown > 0) p.shootCooldown -= dt;
      aiMove(p, dt);
    }

    // --- integrate players ---
    for (const p of players) {
      p.x = clamp(p.x + p.vx * dt, FIELD.left - 10, FIELD.right + 10);
      p.y = clamp(p.y + p.vy * dt, FIELD.top + 6, FIELD.bottom - 6);
      // Keep goalkeepers out of the far half; everyone else may roam.
      if (p.role === 'gk') p.x = p.team === 'home' ? clamp(p.x, FIELD.left - 10, FIELD.left + 170) : clamp(p.x, FIELD.right - 170, FIELD.right + 10);
    }
    // Push overlapping players apart — except the ball carrier, who cannot
    // be shoved backwards by a defender running into him (that used to push
    // an attacker the wrong way across the pitch; the tackle timer is what
    // wins the ball, not body-checking).
    for (let i = 0; i < players.length; i += 1) {
      for (let j = i + 1; j < players.length; j += 1) {
        const a = players[i]; const b = players[j];
        if (ball.owner === a || ball.owner === b) continue;
        const d = dist(a.x, a.y, b.x, b.y);
        const min = PLAYER.radius * 2 - 2;
        if (d > 0.01 && d < min) {
          const push = (min - d) / 2;
          const nx = (b.x - a.x) / d; const ny = (b.y - a.y) / d;
          a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        }
      }
    }

    // --- ball with an owner: dribble, shoot, pass, get tackled ---
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + (o.vx * 0.06);
      ball.y = o.y + (o.vy * 0.06) + 14;
      ball.vx = 0; ball.vy = 0;
      if (o.isYou) {
        if (input.shoot) events |= shoot(o, my);
        else if (input.pass) events |= passBall(o);
      }
      // Tackles: a defender glued to the carrier wins it after a short wrestle.
      for (const foe of players) {
        if (foe.team === o.team) continue;
        if (dist(foe.x, foe.y, o.x, o.y) < PLAYER.radius * 2 + 4) {
          foe.steal += dt;
          if (foe.steal > 1.6) {
            foe.steal = 0;
            ball.owner = null;
            ball.vx = (random() - 0.5) * 260; ball.vy = (random() - 0.5) * 260;
            ball.x = o.x; ball.y = o.y;
            state.tackles += 1;
            events |= EVENT_TACKLE;
            break;
          }
        } else foe.steal = Math.max(0, foe.steal - dt * 2);
      }
      return events;
    }

    // --- loose ball ---
    ball.x += ball.vx * dt; ball.y += ball.vy * dt;
    const decay = Math.exp(-1.6 * dt);
    ball.vx *= decay; ball.vy *= decay;
    if (Math.abs(ball.vx) < 4) ball.vx = 0;
    if (Math.abs(ball.vy) < 4) ball.vy = 0;

    // Goal or wall? The mouth is open; everywhere else the ball bounces.
    const inMouth = ball.y > GOAL.top && ball.y < GOAL.bottom;
    if (ball.x < FIELD.left - GOAL.depth && inMouth) {
      state.away += 1; state.lastGoal = 'away'; state.goalTimer = 2.6;
      ball.x = FIELD.left - 14; return events | EVENT_GOAL_AWAY;
    }
    if (ball.x > FIELD.right + GOAL.depth && inMouth) {
      state.home += 1; state.lastGoal = 'home'; state.goalTimer = 2.6;
      ball.x = FIELD.right + 14; return events | EVENT_GOAL_HOME;
    }
    // The end lines bounce the ball everywhere except in the goal mouth,
    // where it must be allowed to travel into the net (past FIELD + depth)
    // for the goal check above to ever fire.
    if (ball.x < FIELD.left + BALL.radius && !inMouth) { ball.x = FIELD.left + BALL.radius; ball.vx = Math.abs(ball.vx) * 0.55; }
    if (ball.x > FIELD.right - BALL.radius && !inMouth) { ball.x = FIELD.right - BALL.radius; ball.vx = -Math.abs(ball.vx) * 0.55; }
    if (ball.y < FIELD.top + BALL.radius) { ball.y = FIELD.top + BALL.radius; ball.vy = Math.abs(ball.vy) * 0.55; }
    if (ball.y > FIELD.bottom - BALL.radius) { ball.y = FIELD.bottom - BALL.radius; ball.vy = -Math.abs(ball.vy) * 0.55; }

    // Catch a slow ball, deflect a fast one (a goalkeeper save reads as a deflection).
    // A really fast shot beats a player who is not almost exactly in its path:
    // the ball flies past, which is what makes corner-placed shots score.
    const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    for (const p of players) {
      const d = dist(p.x, p.y, ball.x, ball.y);
      // A shot at full pace flies past outfield players; only the goalkeeper,
      // close to its line, can get a hand to it.
      if (speed >= 520 && (p.role !== 'gk' || d > 18)) continue;
      if (d < PLAYER.radius + BALL.radius + 4) {
        if (speed < 520) {
          ball.owner = p; ball.lastTouch = p.team; ball.vx = 0; ball.vy = 0;
          if (p.role === 'gk' && speed > 260) { state.saves += 1; events |= EVENT_SAVE; }
          break;
        }
        // Fast ball: knock it away from the player.
        const nx = (ball.x - p.x) / (d || 1); const ny = (ball.y - p.y) / (d || 1);
        ball.vx = nx * speed * 0.45 + (random() - 0.5) * 120;
        ball.vy = ny * speed * 0.45 + (random() - 0.5) * 120;
        if (p.role === 'gk') { state.saves += 1; events |= EVENT_SAVE; }
        break;
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, kickoff };
}
