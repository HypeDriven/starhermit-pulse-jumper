'use strict';

// Versioned level content: deterministic generation + offline validation.

import { CONTENT_VERSION, STEP_SECONDS, FORM_PULSE, FORM_WISP, ROOF_Y } from './constants.js';
import { mulberry32 } from './prng.js';
import { createRun, applyCommand, scoreOf } from './rules.js';

export const THEMES = ['neon-grid', 'sunset-wire', 'void-pulse', 'mono-chrome', 'aurora'];

function round2(v) { return Math.round(v * 100) / 100; }

// Build a level from a seeded stream and a difficulty recipe.
export function buildLevel({ id, seed, speed, length, count, gateProb, gemProb, mastery, theme, tutorialFlags }) {
  const rng = mulberry32(seed >>> 0);
  const obstacles = [];
  const gems = [];
  // Safe spacing so the greedy solver can always land and re-jump.
  const minGap = Math.ceil(speed * 1.2) + 4;
  let x = 15;
  for (let i = 0; i < count && x < length - 20; i++) {
    const kind = rng() < gateProb ? 'gate' : 'low';
    obstacles.push({ x: round2(x), kind });
    if (kind === 'low' && rng() < gemProb) gems.push({ x: round2(x), y: 2.0 });
    else if (kind === 'gate' && rng() < gemProb * 0.6) gems.push({ x: round2(x), y: 1.0 });
    x += minGap + Math.floor(rng() * minGap * (mastery ? 0.5 : 1.2));
  }
  // Ground gems between obstacles.
  for (let g = 25; g < length - 10; g += 25) {
    if (rng() < 0.5 && !obstacles.some((o) => Math.abs(o.x - g) < 3)) {
      gems.push({ x: round2(g), y: 1.0 });
    }
  }
  gems.sort((a, b) => a.x - b.x);
  const checkpoints = [];
  for (let c = 30; c < length - 5; c += 30) checkpoints.push(c);
  return {
    id, version: CONTENT_VERSION, seed: seed >>> 0,
    speed: round2(speed), length: Math.round(length),
    theme, par: Math.round((length / speed) * 1.05),
    tutorialFlags: tutorialFlags || null,
    mastery: !!mastery,
    obstacles, gems, checkpoints,
  };
}

// 40 journey stages, mastery stage every 8th.
export function journeyLevel(index) { // index: 1..40
  const i = Math.min(Math.max(1, index | 0), 40);
  const mastery = i % 8 === 0;
  const speed = Math.min(10 + (i - 1) * 0.15, 16);
  let length = 150 + i * 5;
  let count = 4 + Math.floor(i * 0.8);
  if (mastery) { length *= 1.3; count += 4; }
  const gateProb = i < 6 ? 0 : Math.min(0.12 + i * 0.01, 0.45);
  const gemProb = Math.min(0.4 + i * 0.01, 0.8);
  return buildLevel({
    id: 'journey-' + i, seed: 1000 + i * 77,
    speed, length, count, gateProb, gemProb, mastery,
    theme: THEMES[(i - 1) % THEMES.length],
  });
}

export function journeyCount() { return 40; }
export const SKETCH_SLOTS = 8;
const SKETCH_SPACING = 14;

// Codes name a versioned course recipe. They reproduce geometry and speed
// without inheriting the sender's progression, ranking, or run state.
export function sharedCourseCode(level) {
  if (level.version !== 1) return null;
  const [kind, value] = level.id.split('-', 2);
  if (kind === 'journey') return 'PJ1-J' + value + (level.heat ? 'H' + level.heat : '');
  if (kind === 'drop') { const [, pack, n] = level.id.split('-'); return 'PJ1-K' + (DROPS.findIndex((d) => d.id === pack) + 1) + n; }
  if (kind === 'practice') return 'PJ1-P' + value;
  if (kind === 'learn') return 'PJ1-L' + value;
  if (kind === 'challenge') return value === 'speed' ? 'PJ1-CS' : 'PJ1-CM';
  if (kind === 'daily') return 'PJ1-D' + level.id.slice(6).replaceAll('-', '');
  if (kind === 'sketch') return 'PJ1-X' + value;
  return null;
}

export function sharedCourseLevel(input) {
  const code = input.trim().toUpperCase();
  if (code.startsWith('PJ1-X')) return sketchLevel(code.slice(5));
  const drop = /^PJ1-K([1-9])([1-9])$/.exec(code);
  if (drop) {
    const pack = DROPS[Number(drop[1]) - 1];
    return pack && Number(drop[2]) <= pack.stages ? dropLevel(Number(drop[1]), Number(drop[2])) : null;
  }
  const heat = /^PJ1-J([0-9]{1,2})H([1-5])$/.exec(code);
  if (heat) return heatLevel(Number(heat[1]), Number(heat[2]));
  const match = /^PJ1-(J|P|L|D|C)([0-9]{1,8}|[MS])$/.exec(code);
  if (!match) return null;
  const [, kind, value] = match;
  const n = Number(value);
  if (kind === 'J' && n >= 1 && n <= 40 && String(n) === value) return journeyLevel(n);
  if (kind === 'P' && n >= 1 && n <= 5 && String(n) === value) return practiceLevel(n);
  if (kind === 'L' && n >= 1 && n <= 3 && String(n) === value) return tutorialLevel(n);
  if (kind === 'C' && (value === 'M' || value === 'S')) return challengeLevel(value === 'S' ? 'speed' : 'moves');
  if (kind === 'D' && /^\d{8}$/.test(value)) {
    const date = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`;
    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date) return dailyLevel(date);
  }
  return null;
}

export function sketchCode(slots) {
  const finish = slots.indexOf('F');
  if (finish < 0 || slots.length !== SKETCH_SLOTS) return null;
  const layout = slots.slice(0, finish + 1).join('');
  return validSketch(layout) ? 'PJ1-X' + layout : null;
}

function validSketch(layout) {
  return layout.length <= SKETCH_SLOTS && /^[.SGJ]*F$/.test(layout);
}

function sketchLevel(layout) {
  if (!validSketch(layout)) return null;
  const length = layout.length * SKETCH_SPACING;
  const speed = 10;
  const level = {
    id: 'sketch-' + layout, version: CONTENT_VERSION, seed: seedFor('pulse-sketch|' + layout),
    speed, length, theme: 'neon-grid', par: Math.ceil(length / speed),
    tutorialFlags: null, mastery: false, obstacles: [], gems: [], checkpoints: [],
  };
  for (let i = 0; i < layout.length - 1; i++) {
    const x = (i + 1) * SKETCH_SPACING;
    const tile = layout[i];
    if (tile === 'S') level.obstacles.push({ x, kind: 'low' });
    if (tile === 'G') level.obstacles.push({ x, kind: 'gate' });
    if (tile === 'J') level.gems.push({ x, y: 1 });
  }
  for (let x = 30; x < length - 5; x += 30) level.checkpoints.push(x);
  return level;
}

// Daily level: one immutable seed per UTC day.
export function dailySeedFor(dateString) { // 'YYYY-MM-DD'
  return seedFor('pulse-daily|' + dateString);
}

function seedFor(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function dailyLevel(dateString) {
  const seed = dailySeedFor(dateString);
  const rng = mulberry32(seed);
  const speed = 11 + rng() * 3;
  return buildLevel({
    id: 'daily-' + dateString, seed,
    speed, length: 260 + Math.floor(rng() * 60), count: 18 + Math.floor(rng() * 8),
    gateProb: 0.25 + rng() * 0.15, gemProb: 0.6, mastery: false,
    theme: THEMES[Math.floor(rng() * THEMES.length)],
  });
}

export function practiceLevel(difficulty) { // 1..5
  const d = Math.min(Math.max(1, difficulty | 0), 5);
  return buildLevel({
    id: 'practice-' + d, seed: 9000 + d * 131,
    speed: 9 + d, length: 140 + d * 40, count: 5 + d * 4,
    gateProb: d < 2 ? 0 : 0.1 + d * 0.06, gemProb: 0.6, mastery: false,
    theme: THEMES[d % THEMES.length],
  });
}

// Challenge variants: 'move-limit' (fewest actions target) and 'speed' (fast).
export function challengeLevel(kind) {
  if (kind === 'speed') {
    const l = buildLevel({
      id: 'challenge-speed', seed: 4242, speed: 16, length: 300, count: 26,
      gateProb: 0.3, gemProb: 0.5, mastery: true, theme: 'void-pulse',
    });
    l.challenge = { kind: 'speed', target: Math.ceil(300 / 16) };
    return l;
  }
  const l = buildLevel({
    id: 'challenge-moves', seed: 1717, speed: 11, length: 220, count: 16,
    gateProb: 0.3, gemProb: 0.5, mastery: false, theme: 'mono-chrome',
  });
  l.challenge = { kind: 'move-limit', maxActions: 24 };
  return l;
}

// Learn-mode tutorial lessons; completion requires performing the taught action.
export function tutorialLevel(lesson) { // 1..3
  if (lesson === 1) {
    return {
      id: 'learn-1', version: CONTENT_VERSION, seed: 11, speed: 8, length: 70,
      theme: 'neon-grid', par: 10, mastery: false,
      tutorialFlags: { requireJumps: 2, requireForms: 0, lesson: 1 },
      obstacles: [{ x: 20, kind: 'low' }, { x: 40, kind: 'low' }],
      gems: [{ x: 20, y: 2.0 }, { x: 40, y: 2.0 }],
      checkpoints: [30, 60],
    };
  }
  if (lesson === 2) {
    return {
      id: 'learn-2', version: CONTENT_VERSION, seed: 22, speed: 8, length: 80,
      theme: 'sunset-wire', par: 11, mastery: false,
      tutorialFlags: { requireJumps: 0, requireForms: 1, lesson: 2 },
      obstacles: [{ x: 25, kind: 'gate' }, { x: 50, kind: 'gate' }],
      gems: [{ x: 25, y: 1.0 }, { x: 50, y: 1.0 }],
      checkpoints: [30, 60],
    };
  }
  return {
    id: 'learn-3', version: CONTENT_VERSION, seed: 33, speed: 9, length: 110,
    theme: 'void-pulse', par: 13, mastery: false,
    tutorialFlags: { requireJumps: 2, requireForms: 1, lesson: 3 },
    obstacles: [
      { x: 20, kind: 'low' }, { x: 45, kind: 'gate' },
      { x: 70, kind: 'low' }, { x: 92, kind: 'gate' },
    ],
    gems: [{ x: 20, y: 2.0 }, { x: 45, y: 1.0 }, { x: 70, y: 2.0 }],
    checkpoints: [30, 60, 90],
  };
}

// --- Same course, five heats ----------------------------------------------------
// A cleared Journey stage retimed: the same slabs, gates and gems at five run
// speeds, slow chart (1) to dense (5). Heat 3 is the stage itself.
export const HEAT_SPEEDS = [0.8, 0.9, 1, 1.12, 1.25];
export function heatLevel(index, heat) {
  const n = Math.min(Math.max(1, index | 0), 40);
  const h = Math.min(Math.max(1, heat | 0), 5);
  const base = journeyLevel(n);
  const speed = round2(base.speed * HEAT_SPEEDS[h - 1]);
  return {
    ...base, id: h === 3 ? base.id : base.id + '-h' + h, speed, heat: h,
    par: Math.round((base.length / speed) * 1.05), mastery: false,
  };
}

// --- New course drops --------------------------------------------------------------
// Free packs of stages that arrive on a schedule (UTC date). Each pack teaches
// one new piece: gravity gates (flip), the wisp third form with its beams,
// the Gatekeeper finale, and a remix of all three.
export const DROPS = [
  { id: 'flip', date: '2026-11-21', stages: 3, name: 'Flip drop' },
  { id: 'wisp', date: '2026-11-28', stages: 3, name: 'Wisp drop' },
  { id: 'keeper', date: '2026-12-05', stages: 3, name: 'Gatekeeper drop' },
  { id: 'remix', date: '2026-12-12', stages: 3, name: 'Remix drop' },
];
const GATEKEEPER_PATTERN = ['low', 'gate', 'low', 'low', 'gate', 'low'];

/** The packs that have arrived by `today` (YYYY-MM-DD). */
export function dropsArrived(today) { return DROPS.filter((d) => d.date <= today); }

export function dropLevel(packIndex, n) { // packIndex 1..4, n 1..3
  const pack = DROPS[Math.min(Math.max(1, packIndex | 0), DROPS.length) - 1];
  const stage = Math.min(Math.max(1, n | 0), pack.stages);
  const rng = mulberry32(31000 + DROPS.indexOf(pack) * 977 + stage * 61);
  const speed = round2(11 + stage * 0.8 + DROPS.indexOf(pack) * 0.3);
  const gap = Math.ceil(speed * 1.2) + 4;
  const feat = {
    flip: pack.id === 'flip' || pack.id === 'remix',
    wisp: pack.id === 'wisp' || pack.id === 'remix',
    keeper: pack.id === 'keeper' || pack.id === 'remix',
  };
  const obstacles = [];
  const gems = [];
  const count = 7 + stage * 2;
  let x = 18, roof = false, sinceFlip = 0;
  for (let i = 0; i < count; i++) {
    if (feat.flip && i > 0 && i % 3 === 0) {
      x += 8;
      obstacles.push({ x: round2(x), kind: 'flip' });
      roof = !roof;
      x += 24; // room to cross to the other surface before the next piece
      sinceFlip = 0;
    }
    let kind = 'low';
    const roll = rng();
    if (feat.wisp && roll < 0.35) kind = 'beam';
    else if (roll < 0.6) kind = 'gate';
    const o = { x: round2(x), kind };
    if (roof) o.roof = true;
    obstacles.push(o);
    if (rng() < 0.5) gems.push({ x: round2(x), y: roof ? ROOF_Y - 2.0 : 2.0 });
    x += gap + Math.floor(rng() * gap * 0.6);
    sinceFlip += 1;
  }
  let gatekeeper = false;
  if (feat.keeper) {
    // the Gatekeeper's wall: a fixed pattern of slabs and gates on the last stretch
    gatekeeper = true;
    x += 6;
    const wall = feat.flip && roof ? GATEKEEPER_PATTERN : GATEKEEPER_PATTERN;
    for (const kind of wall) {
      const o = { x: round2(x), kind };
      if (roof) o.roof = true;
      obstacles.push(o);
      x += gap;
    }
  }
  const length = Math.ceil(x + 22);
  const checkpoints = [];
  for (let c = 30; c < length - 5; c += 30) checkpoints.push(c);
  return {
    id: 'drop-' + pack.id + '-' + stage, version: CONTENT_VERSION, seed: 31000 + DROPS.indexOf(pack) * 977 + stage * 61,
    speed, length, theme: THEMES[(DROPS.indexOf(pack) + stage) % THEMES.length], par: Math.round((length / speed) * 1.05),
    tutorialFlags: null, mastery: false, tri: feat.wisp, gatekeeper, drop: { pack: pack.id, stage },
    obstacles, gems, checkpoints,
  };
}

// --- Offline validator -----------------------------------------------------

// Greedy deterministic solver: jump low obstacles, phase through gates.
export function solveLevel(level, maxTicks) {
  let state = createRun(level);
  const bound = maxTicks || Math.ceil(level.length / level.speed / STEP_SECONDS) + 120;
  const commands = [];
  while (state.phase === 'active' && state.tick < bound) {
    let cmd = 'none';
    const next = level.obstacles[state.obstacleIndex];
    if (next) {
      const gap = next.x - state.x;
      if (next.kind === 'gate' && gap < 0.6 * state.speed && state.form === FORM_PULSE) {
        cmd = 'form';
      } else if (next.kind === 'beam' && gap < 0.3 * state.speed && state.form !== FORM_WISP) {
        cmd = 'form';
      } else if (next.kind === 'low' && state.grounded && gap <= 0.37 * state.speed && gap > 0) {
        cmd = 'jump';
      }
    }
    commands.push(cmd);
    state = applyCommand(state, level, cmd);
    if (!Number.isFinite(state.x) || !Number.isFinite(state.y) || !Number.isFinite(state.vy)) {
      return { state, commands, reason: 'nan-physics' };
    }
  }
  return { state, commands, reason: null };
}

// Prove a level is completable with bounded duration and no soft locks.
export function validateLevel(level) {
  const bound = Math.ceil(level.length / level.speed / STEP_SECONDS) + 120;
  const { state, reason } = solveLevel(level, bound);
  if (reason) return { ok: false, reason };
  if (state.phase !== 'won') {
    return { ok: false, reason: state.phase === 'dead' ? 'solver-died:' + state.terminalReason : 'timeout' };
  }
  if (state.tick > bound) return { ok: false, reason: 'unbounded-duration' };
  const score = scoreOf(state);
  if (!Number.isInteger(score.total)) return { ok: false, reason: 'non-integer-score' };
  return { ok: true, ticks: state.tick, gems: state.gemsCollected, score };
}
