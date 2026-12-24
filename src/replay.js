import { baseStats, FIELD, makeLevel, pathLength, resolve, spareLineBonus } from './logic.js';
import { levelRand } from './booth.js';

/** Makes a deterministic, ink-limited route through the day's gold on field 1. */
export function demoLines(day) {
  const stats = baseStats();
  const remaining = makeLevel(1, levelRand(day, 1))
    .filter((item) => item.kind === 'gold')
    .map((item) => ({ x: Math.round(item.x), y: Math.round(item.y) }));
  const lines = [];
  const nearest = (origin) => {
    let closest = 0;
    for (let index = 1; index < remaining.length; index += 1) {
      const current = remaining[index];
      const best = remaining[closest];
      if (Math.hypot(current.x - origin.x, current.y - origin.y) < Math.hypot(best.x - origin.x, best.y - origin.y)) closest = index;
    }
    return remaining.splice(closest, 1)[0];
  };

  while (remaining.length && lines.length < stats.strokes) {
    const path = [nearest({ x: FIELD.w / 2, y: FIELD.h / 2 })];
    while (remaining.length) {
      const next = nearest(path[path.length - 1]);
      if (pathLength([...path, next]) > stats.ink) { remaining.unshift(next); break; }
      path.push(next);
    }
    if (path.length === 1) path.splice(0, 1, { x: path[0].x - 24, y: path[0].y }, { x: path[0].x + 24, y: path[0].y });
    lines.push(path);
  }
  return lines;
}

/** Rebuilds field 1 for the day and resolves each saved line in order. */
export function replayLines(day, lines, spare = 0) {
  const items = makeLevel(1, levelRand(day, 1));
  const saved = Array.isArray(lines) ? lines : [];
  const results = [];
  for (const points of saved) {
    if (!Array.isArray(points)) continue;
    const path = points.filter((point) => point && Number.isFinite(point.x) && Number.isFinite(point.y)).map(({ x, y }) => ({ x, y }));
    if (path.length < 2) continue;
    results.push({ path, result: resolve(items, path, baseStats()) });
  }
  const fieldScore = results.reduce((sum, line) => sum + line.result.total, 0);
  const unused = Number.isFinite(spare) ? Math.max(0, Math.floor(spare)) : 0;
  const bonus = spareLineBonus(items, unused, fieldScore);
  return { items, lines: results, total: fieldScore + bonus, bonus, spare: unused };
}