'use strict';

// Runner icons: earned looks (a silhouette and a PULSE color). Unlocks are
// derived from the stored progress, so the save format only gains the choice.

export const ICONS = Object.freeze([
  { id: 'spark', shape: 'sphere', color: 0x22d3ee, need: { kind: 'start' } },
  { id: 'cube', shape: 'cube', color: 0x34d399, need: { kind: 'journey', n: 3 } },
  { id: 'prism', shape: 'octahedron', color: 0xfb7185, need: { kind: 'lessons' } },
  { id: 'ring', shape: 'torus', color: 0xfacc15, need: { kind: 'journey', n: 8 } },
  { id: 'comet', shape: 'cone', color: 0xa3e635, need: { kind: 'daily' } },
  { id: 'shard', shape: 'tetrahedron', color: 0xf472b6, need: { kind: 'journey', n: 16 } },
  { id: 'crown', shape: 'dodecahedron', color: 0xfb923c, need: { kind: 'heat', n: 5 } },
  { id: 'nova', shape: 'icosahedron', color: 0xffffff, need: { kind: 'journey', n: 40 } },
]);

/** Whether the icon at `index` is earned. */
export function iconUnlocked(progress, index) {
  const icon = ICONS[index];
  if (!icon || !progress) return false;
  const n = icon.need.n;
  switch (icon.need.kind) {
    case 'start': return true;
    case 'journey': return !!(progress.journeyBest && progress.journeyBest['journey-' + n] !== undefined);
    case 'lessons': return Object.keys(progress.tutorialDone || {}).length >= 3;
    case 'daily': return Object.keys(progress.dailyBest || {}).length >= 1;
    case 'heat': return Object.keys(progress.heatCleared || {}).some((k) => k.endsWith('-h' + n));
    default: return false;
  }
}

/** The icon to draw: the chosen one if earned, else the first. */
export function activeIcon(progress, chosen) {
  const i = Number.isInteger(chosen) && chosen >= 0 && chosen < ICONS.length && iconUnlocked(progress, chosen) ? chosen : 0;
  return i;
}
