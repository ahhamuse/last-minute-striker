// Every tuning number and colour for Last-Minute Striker, in one place.
// The pitch is a fixed 1280x720 logical area; the renderer scales it to the
// window, so no rule below depends on the screen size. Goals sit left and
// right, so play runs horizontally: you attack the right-hand goal.

export const FIELD = { width: 1280, height: 720, top: 84, bottom: 636, left: 56, right: 1224 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts 90 real seconds; the clock shows it as 90 match minutes. */
export const MATCH_SECONDS = 90;

export const PLAYER = {
  radius: 16,
  speed: 250,
  sprintSpeed: 340,
  accel: 1400,
  staminaMax: 100,
  staminaDrain: 34,
  staminaRegen: 20,
};

export const BALL = {
  radius: 9,
  friction: 0.92,
  maxSpeed: 900,
  dribbleSpeed: 300,
  shootSpeed: 800,
  passSpeed: 520,
  shootCooldown: 0.45,
};

export const GOAL = { top: 300, bottom: 420, depth: 26 };

export const TEAMS = {
  home: { name: 'Azure FC', short: 'AZU', color: '#2f7de1', dark: '#1b4f96', kit: '#eaf3ff' },
  away: { name: 'Crimson FC', short: 'CRI', color: '#e0393e', dark: '#8f1d22', kit: '#ffe9e9' },
};

export const PALETTE = {
  backdrop: '#0d1a12',
  grassA: '#2f9e4f',
  grassB: '#2a8f47',
  line: 'rgba(255,255,255,0.85)',
  panel: '#101c26',
  panelEdge: '#2b4a63',
  text: '#f2f7f2',
  muted: '#a8bcc4',
  gold: '#f2c94c',
  ball: '#ffffff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'last-minute-striker.best';
export const BEST_SCORE_KEY = 'last-minute-striker.best-score';
