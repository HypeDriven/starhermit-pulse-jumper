'use strict';

// The chart of a course: every action the greedy line takes (the beat strip)
// and the track a course runs to — a tempo, a start offset and a bassline
// chosen so those actions land on the beat. Pure and deterministic.

import { STEP_SECONDS, FORM_PULSE, FORM_NOVA, FORM_WISP } from './constants.js';
import { createRun, applyCommand } from './rules.js';
import { solveLevel } from './levels.js';
import { mulberry32 } from './prng.js';

const FORM_NAMES = { [FORM_PULSE]: 'pulse', [FORM_NOVA]: 'nova', [FORM_WISP]: 'wisp' };

/** Every jump and form change on the way to the finish, in order: [{ x, tick, action }]
 * with action 'jump' | 'pulse' | 'nova' | 'wisp' (the form it changes to). */
export function beatStrip(level) {
  const { commands } = solveLevel(level);
  const out = [];
  let state = createRun(level);
  for (let i = 0; i < commands.length; i++) {
    const before = state;
    state = applyCommand(state, level, commands[i]);
    if (commands[i] === 'jump' && before.grounded) out.push({ x: Math.round(state.x * 10) / 10, tick: i, action: 'jump' });
    else if (commands[i] === 'form') out.push({ x: Math.round(state.x * 10) / 10, tick: i, action: FORM_NAMES[state.form] });
  }
  return out;
}

const DEFAULT_TRACK = { bpm: 112, offset: 0, notes: [55, 55, 82.4, 55, 65.4, 55, 73.4, 98], alignment: 0 };
const SCALE = [55, 61.7, 65.4, 73.4, 82.4, 98, 110]; // low A-minor-ish steps

/** The course's track: the tempo (90–144 BPM) whose beat grid the action times fall closest to,
 * the offset (seconds from the start to a beat) and a bassline from the course seed.
 * `alignment` is 0..1 (1: every action on a beat). */
export function trackFor(level) {
  const times = beatStrip(level).filter((a) => a.action === 'jump' || a.action === 'nova' || a.action === 'wisp')
    .map((a) => (a.tick + 1) * STEP_SECONDS);
  if (times.length < 2) return { ...DEFAULT_TRACK, notes: DEFAULT_TRACK.notes.slice() };
  let best = null;
  for (let bpm = 90; bpm <= 144; bpm++) {
    let c = 0, s = 0;
    for (const t of times) { const a = 2 * Math.PI * t * bpm / 60; c += Math.cos(a); s += Math.sin(a); }
    const r = Math.hypot(c, s) / times.length;
    if (!best || r > best.r + 1e-9) best = { bpm, r, phase: Math.atan2(s, c) };
  }
  // a beat lands when t * bpm / 60 = k - phase / 2pi
  const beat = 60 / best.bpm;
  const offset = ((-best.phase / (2 * Math.PI)) % 1 + 1) % 1 * beat;
  const rng = mulberry32((level.seed >>> 0) ^ 0x5eed);
  const notes = [];
  for (let i = 0; i < 8; i++) notes.push(i === 0 || i === 4 ? SCALE[0] : SCALE[Math.floor(rng() * SCALE.length)]);
  return { bpm: best.bpm, offset: Math.round(offset * 1000) / 1000, notes, alignment: Math.round(best.r * 100) / 100 };
}
