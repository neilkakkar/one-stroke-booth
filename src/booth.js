// The booth rules, with no drawing code: the day's seed, the clocks, the initials and the leaderboard.
import { rng, shuffle } from './kit.js';
import { UPGRADES } from './logic.js';

export const BOOTH = {
  levels: 3, // A run is three fields. Each field gives three lines.
  aimSeconds: 12, // The time to start a line. At zero the line is lost: this keeps the queue moving.
  pickSeconds: 8, // The time to take an upgrade. At zero the first card is taken.
  idleSeconds: 25, // No touch for this long during a run: the player walked away, so the run ends.
  attractSeconds: 15, // With no one at the start screen, replay the best run of the day.
  scoreSeconds: 20, // The score screen goes back to the start screen after this long.
  boardSize: 10,
};

/** "2026-12-08" in the booth's own time zone: the leaderboard and the fields change at local midnight. */
export const dayKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** A whole number from a text, so that the same day always gives the same fields. */
export function hash(text) {
  let value = 2166136261;
  for (const char of text) { value ^= char.codePointAt(0); value = Math.imul(value, 16777619) >>> 0; }
  return value || 1;
}

/** Every fan on one day plays the same three fields and sees the same upgrade offers: the board is fair, and the queue learns by watching. */
export const levelRand = (day, level) => rng(hash(`${day}#field${level}`));
export function offersFor(day, level, taken) {
  const open = UPGRADES.filter((upgrade) => !(upgrade.once && taken.includes(upgrade.id)));
  return shuffle(levelRand(day, level + 100), open).slice(0, 3);
}

/** Three letters, A to Z, as on an arcade machine. Anything else is dropped. */
export const cleanInitials = (text) => String(text).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);

/**
 * Adds one score to a day's list and keeps it sorted: the high score first; on a tie, the earlier score first.
 * Returns { list, rank } where rank counts from 1 among all scores of the day (the list keeps them all, the board shows the top).
 */
export function addScore(list, entry) {
  const next = [...list, entry].sort((a, b) => b.score - a.score || a.at - b.at);
  return { list: next, rank: next.indexOf(entry) + 1 };
}

/** The storage key of a day's scores. The board screen reads the same key. */
export const scoresKey = (day) => `booth:scores:${day}`;
