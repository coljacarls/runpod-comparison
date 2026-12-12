import { describe, expect, it } from 'vitest';
import { compare, costPerImage, durationFromTimes, formatDuration, parseDuration } from './calc';
import type { Pod, Run } from './model';

const pod: Pod = { id: 'a', name: 'A', hourlyRate: 0.6 };
const run = (o: Partial<Run>): Run => ({ id: 'r', podId: 'a', images: 100, chunkSize: 4, durationSec: 3600, createdAt: '', ...o });

describe('Kosten', () => {
  it('Stundenpreis × Stunden ÷ Bilder', () => {
    expect(costPerImage(run({ images: 100, durationSec: 1800 }), pod)).toBeCloseTo(0.003);
  });
  it('fasst Läufe gewichtet zusammen und sortiert', () => {
    const b: Pod = { id: 'b', name: 'B', hourlyRate: 1.2 };
    const rows = compare([pod, b], [
      run({ images: 100, durationSec: 3600 }), run({ id: 'x', images: 300, durationSec: 3600 }),
      run({ id: 'y', podId: 'b', images: 1000, durationSec: 3600, chunkSize: 8 }),
    ], false);
    expect(rows.map((r) => r.pod.id)).toEqual(['b', 'a']);
    expect(rows[1].costPerImage).toBeCloseTo(1.2 / 400);
  });
  it('trennt nach Chunk-Größe', () => {
    const rows = compare([pod], [run({}), run({ id: 'z', chunkSize: 8 })], true);
    expect(rows.map((r) => r.chunkSize).sort()).toEqual([4, 8]);
  });
});

describe('Dauer', () => {
  it.each([
    ['01:20:00', 4800], ['12:30', 750], ['1h 20m', 4800], ['90m', 5400], ['45s', 45], ['45', 2700], ['1,5', 90], ['2std 5min', 7500],
  ])('%s', (i, s) => expect(parseDuration(i)).toBe(s));
  it.each(['', 'abc', '00:00:00', '1:61', '1h x'])('ungültig: "%s"', (i) => expect(parseDuration(i)).toBeNull());
  it('formatiert', () => expect(formatDuration(4805)).toBe('01:20:05'));
});

describe('Start/Ende', () => {
  it.each([
    ['09:15', '10:35', 4800], ['23:30', '00:45', 4500], ['8:00', '08:01', 60],
  ])('%s – %s', (a, b, s) => expect(durationFromTimes(a, b)).toBe(s));
  it.each([['10:00', '10:00'], ['24:00', '01:00'], ['', '10:00'], ['10:60', '11:00']])('ungültig: %s – %s', (a, b) =>
    expect(durationFromTimes(a, b)).toBeNull());
});
