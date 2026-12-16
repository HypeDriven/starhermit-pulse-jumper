'use strict';

// Practice marks: drop a mark on the slab you are standing on and retry from
// it instead of the start. Pure and deterministic: a mark is a plain copy of
// the run state, so resuming from it is exactly the run that left it.

import { createRun } from './rules.js';

// A mark can be dropped only in a live run, on the ground. Returns a snapshot
// of the state, or null when no mark may be dropped.
export function dropMark(state) {
  if (!state || state.phase !== 'active' || !state.grounded) return null;
  return { ...state };
}

// A mark belongs to one level; a mark for another level is ignored.
export function markFits(mark, level) {
  return !!mark && !!level && mark.levelId === String(level.id);
}

// The state to retry from: the mark (with the current attempt count), or a
// fresh run from the start when there is no usable mark.
export function resumeRun(level, mark, attempts = 0) {
  if (!markFits(mark, level)) return createRun(level, attempts);
  return { ...mark, attempts: Math.max(0, attempts | 0) };
}
