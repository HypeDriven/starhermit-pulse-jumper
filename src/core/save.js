'use strict';

// Versioned, checksummed local save with migration-safe load.
// Storage is injectable so tests can run without a browser.

import { SAVE_VERSION } from './constants.js';
import { fnv1a } from './prng.js';

const KEY = 'pulse-jumper-save';

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    settings: {
      musicVolume: 0.6, effectsVolume: 0.8, muted: false,
      graphicsTier: 'high', // legacy tier; superseded by `graphics` (kept for old saves)
      // Graphics model (src/render/gfx.js): preset auto|low|balanced|high|ultra,
      // render scale, adaptive resolution, fps readout, per-effect overrides.
      graphics: { preset: 'auto', render_scale: 1, adaptive: true, show_fps: false },
      reducedMotion: false, highContrast: false, largerText: false,
      leftHanded: false, timingAssist: false,
    },
    journeyUnlocked: 1, // highest unlocked journey stage (1-based)
    journeyBest: {}, // levelId -> integer score
    dailyBest: {}, // dateString -> integer score
    tutorialDone: {}, // lesson number -> true
    achievements: {}, // key -> true
    heatCleared: {}, // 'journey-N-hH' -> true (a Journey stage cleared at that heat)
    dropCleared: {}, // 'drop-<pack>-<n>' -> true
  };
}

function checksum(payload) {
  return fnv1a(JSON.stringify(payload));
}

export function encodeSave(save) {
  const payload = { ...save };
  delete payload.checksum;
  return JSON.stringify({ ...payload, checksum: checksum(payload) });
}

// Migrate older payloads forward. Unknown/missing version → defaults merged.
export function migrate(payload) {
  const base = defaultSave();
  if (!payload || typeof payload !== 'object') return base;
  const out = {
    ...base,
    ...payload,
    settings: { ...base.settings, ...(payload.settings || {}) },
    journeyBest: { ...(payload.journeyBest || {}) },
    dailyBest: { ...(payload.dailyBest || {}) },
    tutorialDone: { ...(payload.tutorialDone || {}) },
    achievements: { ...(payload.achievements || {}) },
    heatCleared: { ...(payload.heatCleared || {}) },
    dropCleared: { ...(payload.dropCleared || {}) },
  };
  // Saves from before the graphics model: carry an explicit low/medium choice over.
  if (!payload.settings || typeof payload.settings.graphics !== 'object' || !payload.settings.graphics) {
    const legacy = { low: 'low', medium: 'balanced' }[out.settings.graphicsTier];
    out.settings.graphics = { ...base.settings.graphics, ...(legacy ? { preset: legacy } : {}) };
  }
  out.version = SAVE_VERSION;
  if (!(out.journeyUnlocked >= 1)) out.journeyUnlocked = 1;
  delete out.checksum;
  return out;
}

/**
 * Merge two saves (e.g. this device and the cloud copy written by another
 * device) without losing progress on either side: the higher unlocked journey
 * stage, the better score per journey stage and per daily date, and the union
 * of finished lessons and achievements. Preferences stay `local`'s (the
 * platform settings KV syncs them separately).
 */
export function mergeSaves(local, remote) {
  const a = migrate(local);
  const b = migrate(remote);
  const best = (x, y) => {
    const out = { ...x };
    for (const [k, v] of Object.entries(y)) {
      if (typeof v === 'number' && Number.isFinite(v) && !(out[k] >= v)) out[k] = v;
    }
    return out;
  };
  return {
    ...a,
    journeyUnlocked: Math.max(a.journeyUnlocked, b.journeyUnlocked),
    journeyBest: best(a.journeyBest, b.journeyBest),
    dailyBest: best(a.dailyBest, b.dailyBest),
    tutorialDone: { ...b.tutorialDone, ...a.tutorialDone },
    achievements: { ...b.achievements, ...a.achievements },
    heatCleared: { ...b.heatCleared, ...a.heatCleared },
    dropCleared: { ...b.dropCleared, ...a.dropCleared },
  };
}

export function decodeSave(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (_) { return null; }
  if (!obj || typeof obj !== 'object') return null;
  const { checksum: sum, ...payload } = obj;
  if (typeof sum !== 'string' || checksum(payload) !== sum) return null; // corrupt
  return migrate(payload);
}

export function loadSave(storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return defaultSave();
  let text = null;
  try { text = store.getItem(KEY); } catch (_) { return defaultSave(); }
  if (!text) return defaultSave();
  return decodeSave(text) || defaultSave();
}

export function storeSave(save, storage) {
  const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store) return false;
  try { store.setItem(KEY, encodeSave(migrate(save))); return true; } catch (_) { return false; }
}

export const SAVE_KEY = KEY;
