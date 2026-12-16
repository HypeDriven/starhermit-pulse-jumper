'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  journeyLevel, heatLevel, dropLevel, dropsArrived, DROPS, HEAT_SPEEDS, validateLevel, sharedCourseCode, sharedCourseLevel,
} from '../src/core/levels.js';
import { createRun, applyCommand, hashState, checkLevelShape } from '../src/core/rules.js';
import { runCommands } from '../src/core/session.js';
import { beatStrip, trackFor } from '../src/core/chart.js';
import { ICONS, iconUnlocked, activeIcon } from '../src/core/icons.js';
import { pickOptions, normalize, merge } from '../src/progress.js';
import { FORM_NOVA, FORM_WISP, FORM_PULSE, ROOF_Y, WISP_TICKS } from '../src/core/constants.js';

const step = (level, s, cmd, n = 1) => { for (let i = 0; i < n; i++) s = applyCommand(s, level, i === 0 ? cmd : 'none'); return s; };
const lvl = (obstacles, extra = {}) => ({
  id: 't', version: 1, seed: 1, speed: 10, length: 200, theme: 'neon-grid', par: 20, tutorialFlags: null, mastery: false,
  obstacles, gems: [], checkpoints: [], ...extra,
});

test('heats retime the same course: speeds scale, geometry stays, every heat of every stage is completable', () => {
  for (let n = 1; n <= 40; n++) {
    const base = journeyLevel(n);
    for (let h = 1; h <= 5; h++) {
      const lv = heatLevel(n, h);
      assert.deepEqual(lv.obstacles, base.obstacles);
      assert.deepEqual(lv.gems, base.gems);
      assert.equal(lv.speed, Math.round(base.speed * HEAT_SPEEDS[h - 1] * 100) / 100);
      assert.ok(validateLevel(lv).ok, `stage ${n} heat ${h}`);
    }
  }
  assert.equal(heatLevel(7, 3).id, 'journey-7');
  assert.equal(heatLevel(7, 5).id, 'journey-7-h5');
});

test('drops arrive on their dates and every stage is completable', () => {
  assert.deepEqual(dropsArrived('2026-11-20').map((d) => d.id), []);
  assert.deepEqual(dropsArrived('2026-12-05').map((d) => d.id), ['flip', 'wisp', 'keeper']);
  assert.equal(dropsArrived('2027-01-01').length, DROPS.length);
  DROPS.forEach((pack, pi) => {
    for (let n = 1; n <= pack.stages; n++) {
      const lv = dropLevel(pi + 1, n);
      assert.equal(checkLevelShape(lv), null);
      const v = validateLevel(lv);
      assert.ok(v.ok, `${lv.id}: ${v.reason}`);
      assert.deepEqual(lv, dropLevel(pi + 1, n));
    }
  });
});

test('new course codes round-trip', () => {
  for (const lv of [heatLevel(5, 2), heatLevel(12, 5), dropLevel(2, 3), dropLevel(4, 1)]) {
    const code = sharedCourseCode(lv);
    assert.ok(code, lv.id);
    assert.equal(sharedCourseLevel(code).id, lv.id);
  }
  assert.equal(sharedCourseLevel('PJ1-K91'), null);
  assert.equal(sharedCourseLevel('PJ1-J5H6'), null);
});

test('a gravity gate carries the runner to the roof; jump then lifts the other way', () => {
  const level = lvl([{ x: 20, kind: 'flip' }]);
  let s = createRun(level);
  assert.equal(s.gdir, 1);
  s = step(level, s, 'none', 170);
  assert.equal(s.gdir, -1);
  assert.ok(s.grounded);
  assert.ok(Math.abs(s.y - (ROOF_Y - 0.5)) < 1e-9);
  s = step(level, s, 'jump', 12);
  assert.ok(!s.grounded);
  assert.ok(s.y < ROOF_Y - 0.5);
  s = step(level, s, 'none', 90);
  assert.ok(s.grounded);
  assert.ok(Math.abs(s.y - (ROOF_Y - 0.5)) < 1e-9);
});

test('a slab on the roof is cleared by jumping and still kills a runner that does not', () => {
  const level = lvl([{ x: 20, kind: 'flip' }, { x: 60, kind: 'low', roof: true }]);
  const solved = validateLevel(level);
  assert.ok(solved.ok);
  const dead = runCommands(level, new Array(400).fill('none')).state;
  assert.equal(dead.phase, 'dead');
  assert.equal(dead.terminalReason, 'hit-low');
});

test('the third form: FORM cycles PULSE, NOVA, WISP and the wisp returns to PULSE on its own', () => {
  const level = lvl([], { tri: true });
  let s = createRun(level);
  s = step(level, s, 'form'); assert.equal(s.form, FORM_NOVA);
  s = step(level, s, 'form'); assert.equal(s.form, FORM_WISP);
  assert.equal(s.wisp, WISP_TICKS);
  s = step(level, s, 'none', WISP_TICKS);
  assert.equal(s.form, FORM_PULSE);
  // a plain level still toggles two forms
  const plain = lvl([]);
  let p = step(plain, createRun(plain), 'form'); p = step(plain, p, 'form');
  assert.equal(p.form, FORM_PULSE);
});

test('a beam stops PULSE and NOVA but a wisp slips under it', () => {
  const level = lvl([{ x: 40, kind: 'beam' }], { tri: true });
  assert.equal(runCommands(level, new Array(300).fill('none')).state.terminalReason, 'hit-beam');
  const nova = runCommands(level, ['form', ...new Array(300).fill('none')]).state;
  assert.equal(nova.terminalReason, 'hit-beam');
  const cmds = new Array(1300).fill('none');
  cmds[220] = 'form'; cmds[221] = 'form'; // x ~ 37: NOVA, then the wisp, which lasts past the beam
  const wisp = runCommands(level, cmds).state;
  assert.equal(wisp.phase, 'won');
});

test('old runs hash as before: no new fields leak into plain levels', () => {
  const level = journeyLevel(3);
  let s = createRun(level);
  s = step(level, s, 'jump', 5);
  assert.ok(!hashState(s).includes('NaN'));
  assert.equal(s.gdir, 1);
  assert.equal(s.tri, false);
});

test('the Gatekeeper finale ends a course in its wall of slabs and gates', () => {
  const lv = dropLevel(3, 2);
  assert.equal(lv.gatekeeper, true);
  const tail = lv.obstacles.slice(-6).map((o) => o.kind);
  assert.deepEqual(tail, ['low', 'gate', 'low', 'low', 'gate', 'low']);
});

test('the beat strip lists every jump and form change in order; the track puts them on a beat', () => {
  const lv = journeyLevel(9);
  const strip = beatStrip(lv);
  assert.ok(strip.length >= lv.obstacles.length - 1);
  assert.deepEqual(strip.map((a) => a.tick), strip.map((a) => a.tick).slice().sort((a, b) => a - b));
  assert.ok(strip.every((a) => ['jump', 'pulse', 'nova', 'wisp'].includes(a.action)));
  const t = trackFor(lv);
  assert.ok(t.bpm >= 90 && t.bpm <= 144);
  assert.ok(t.alignment > 0.3 && t.alignment <= 1);
  assert.deepEqual(trackFor(lv), t);
  // every stage has a track, and they are not all the same beat
  const bpms = new Set();
  for (let n = 1; n <= 40; n++) bpms.add(trackFor(journeyLevel(n)).bpm);
  assert.ok(bpms.size > 8);
  assert.equal(trackFor(lvl([])).bpm, 112);
});

test('runner icons unlock from progress and fall back to the first', () => {
  const p = normalize(null);
  assert.ok(iconUnlocked(p, 0));
  for (let i = 1; i < ICONS.length; i++) assert.ok(!iconUnlocked(p, i));
  assert.equal(activeIcon(p, 3), 0);
  const q = { ...p, journeyBest: { 'journey-3': 700, 'journey-8': 600 }, tutorialDone: { 1: true, 2: true, 3: true }, heatCleared: { 'journey-2-h5': true } };
  assert.ok(iconUnlocked(q, 1) && iconUnlocked(q, 2) && iconUnlocked(q, 3) && iconUnlocked(q, 6));
  assert.ok(!iconUnlocked(q, 7));
  assert.equal(activeIcon(q, 3), 3);
  assert.equal(activeIcon(q, 99), 0);
});

test('heat and drop clears and the new options survive normalize, merge and pickOptions', () => {
  const a = normalize({ heatCleared: { 'journey-1-h2': true }, dropCleared: { 'drop-flip-1': true } });
  const b = normalize({ heatCleared: { 'journey-2-h5': true }, dropCleared: { 'drop-wisp-1': true, bogus: 3 } });
  const m = merge(a, b);
  assert.deepEqual(Object.keys(m.heatCleared).sort(), ['journey-1-h2', 'journey-2-h5']);
  assert.deepEqual(Object.keys(m.dropCleared).sort(), ['drop-flip-1', 'drop-wisp-1']);
  assert.deepEqual(pickOptions({ timingOffset: 40, runnerIcon: 3, leftHanded: true }), { timingOffset: 40, runnerIcon: 3, leftHanded: true });
  assert.deepEqual(pickOptions({ timingOffset: 500, runnerIcon: 1.5, timingAssist: 'x' }), {});
});
