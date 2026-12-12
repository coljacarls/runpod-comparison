import type { Pod, Run } from './model';

/** Kosten eines Laufs in USD: Stundenpreis × Stunden */
export function runCost(run: Run, pod: Pod): number {
  return pod.hourlyRate * (run.durationSec / 3600);
}

/** Kosten pro Bild in USD: Stundenpreis × Stunden ÷ Bilder */
export function costPerImage(run: Run, pod: Pod): number {
  return run.images > 0 ? runCost(run, pod) / run.images : NaN;
}

export interface ComparisonRow {
  pod: Pod;
  /** null = alle Chunk-Größen zusammen */
  chunkSize: number | null;
  runs: number;
  images: number;
  durationSec: number;
  totalCost: number;
  costPerImage: number;
  secPerImage: number;
  imagesPerHour: number;
}

function aggregate(pod: Pod, chunkSize: number | null, runs: Run[]): ComparisonRow {
  const images = runs.reduce((s, r) => s + r.images, 0);
  const durationSec = runs.reduce((s, r) => s + r.durationSec, 0);
  const totalCost = pod.hourlyRate * (durationSec / 3600);
  return {
    pod,
    chunkSize,
    runs: runs.length,
    images,
    durationSec,
    totalCost,
    costPerImage: images > 0 ? totalCost / images : NaN,
    secPerImage: images > 0 ? durationSec / images : NaN,
    imagesPerHour: durationSec > 0 ? images / (durationSec / 3600) : NaN,
  };
}

/**
 * Vergleichszeilen, sortiert nach Kosten pro Bild (günstigste zuerst).
 * Mehrere Läufe werden gewichtet zusammengefasst (Gesamtkosten ÷ Gesamtbilder).
 * byChunk = true: je Pod und Chunk-Größe eine eigene Zeile.
 */
export function compare(pods: Pod[], runs: Run[], byChunk: boolean): ComparisonRow[] {
  const rows: ComparisonRow[] = [];
  for (const pod of pods) {
    const podRuns = runs.filter((r) => r.podId === pod.id);
    if (podRuns.length === 0) continue;
    if (!byChunk) {
      rows.push(aggregate(pod, null, podRuns));
      continue;
    }
    const sizes = [...new Set(podRuns.map((r) => r.chunkSize))].sort((a, b) => a - b);
    for (const size of sizes) {
      rows.push(aggregate(pod, size, podRuns.filter((r) => r.chunkSize === size)));
    }
  }
  return rows.sort((a, b) => a.costPerImage - b.costPerImage);
}

/**
 * Liest eine Dauer ein. Erlaubt: "hh:mm:ss", "mm:ss", "1h 20m 5s", "90m", "45s"
 * oder eine reine Zahl (= Minuten, Komma oder Punkt als Dezimaltrenner).
 * Gibt Sekunden zurück, oder null bei ungültiger Eingabe.
 */
export function parseDuration(input: string): number | null {
  const s = input.trim().toLowerCase().replace(',', '.');
  if (!s) return null;

  if (/^\d+(:\d{1,2}){1,2}$/.test(s)) {
    const parts = s.split(':').map(Number);
    if (parts.slice(1).some((p) => p >= 60)) return null;
    const [h, m, sec] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
    const total = h * 3600 + m * 60 + sec;
    return total > 0 ? total : null;
  }

  if (/^\d+(\.\d+)?$/.test(s)) {
    const total = Math.round(parseFloat(s) * 60);
    return total > 0 ? total : null;
  }

  const re = /(\d+(?:\.\d+)?)\s*(std|h|min|m|sek|sec|s)/g;
  let total = 0;
  let consumed = '';
  for (const m of s.matchAll(re)) {
    const v = parseFloat(m[1]);
    const unit = m[2];
    total += unit === 'h' || unit === 'std' ? v * 3600 : unit.startsWith('m') ? v * 60 : v;
    consumed += m[0];
  }
  if (consumed.replace(/\s/g, '') !== s.replace(/\s/g, '')) return null;
  total = Math.round(total);
  return total > 0 ? total : null;
}

/** Liest eine Uhrzeit "hh:mm" (oder "h:mm") und gibt Minuten seit Mitternacht zurück. */
export function parseClock(input: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * Dauer in Sekunden aus Start- und End-Uhrzeit (hh:mm).
 * Liegt das Ende vor dem Start, lief der Lauf über Mitternacht (+24 h).
 */
export function durationFromTimes(start: string, end: string): number | null {
  const a = parseClock(start);
  const b = parseClock(end);
  if (a === null || b === null || a === b) return null;
  return ((b - a + 1440) % 1440) * 60;
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.round(sec % 60);
  return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
}
