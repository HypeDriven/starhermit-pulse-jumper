'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceLevel, journeyLevel } from '../src/core/levels.js';
import { createRun, applyCommand, hashState } from '../src/core/rules.js';
import { dropMark, markFits, resumeRun } from '../src/core/marks.js';

function advance(level, state, ticks) {
  for (let i = 0; i < ticks; i++) state = applyCommand(state, level, 'none');
  return state;
}

test('a mark drops only in a live run on the ground', () => {
  const level = practiceLevel(1);
  const s0 = createRun(level);
  assert.ok(dropMark(s0));
  const air = applyCommand(s0, level, 'jump');
  assert.equal(dropMark(air), null);
  assert.equal(dropMark({ ...s0, phase: 'dead' }), null);
  assert.equal(dropMark(null), null);
});

test('retrying from a mark resumes the same run, not the start', () => {
  const level = practiceLevel(1);
  const mark = dropMark(advance(level, createRun(level), 40));
  const back = resumeRun(level, mark, 2);
  assert.equal(back.tick, 40);
  assert.ok(back.x > 0);
  assert.equal(back.attempts, 2);
  // resuming then stepping equals stepping straight through
  const direct = advance(level, advance(level, createRun(level, 2), 40), 30);
  assert.equal(hashState(advance(level, back, 30)), hashState(direct));
  // the mark itself is untouched by the retry
  assert.equal(mark.attempts, 0);
});

test('no mark, or a mark from another level, restarts from the beginning', () => {
  const level = practiceLevel(1);
  const other = journeyLevel(1);
  const foreign = dropMark(advance(other, createRun(other), 60));
  assert.ok(!markFits(foreign, level));
  assert.equal(hashState(resumeRun(level, foreign, 1)), hashState(createRun(level, 1)));
  assert.equal(hashState(resumeRun(level, null, 0)), hashState(createRun(level, 0)));
});
