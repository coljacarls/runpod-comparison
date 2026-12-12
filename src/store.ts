import type { AppData, Pod, Run } from './model';

const KEY = 'runpod-vergleich:v1';

function empty(): AppData {
  return { version: 1, pods: [], runs: [] };
}

export function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? validate(JSON.parse(raw)) : empty();
  } catch {
    return empty();
  }
}

export function save(data: AppData): void {
  localStorage.setItem(KEY, JSON.stringify(data));
}

export function newId(): string {
  return crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** Prüft importierte Daten und wirft bei ungültigem Format. */
export function validate(input: unknown): AppData {
  const d = input as Partial<AppData>;
  if (!d || !Array.isArray(d.pods) || !Array.isArray(d.runs)) {
    throw new Error('Ungültiges Format: "pods" und "runs" fehlen.');
  }
  const pods: Pod[] = d.pods.map((p) => {
    if (typeof p.id !== 'string' || typeof p.name !== 'string' || !(p.hourlyRate >= 0)) {
      throw new Error('Ungültiger Pod-Eintrag.');
    }
    return { id: p.id, name: p.name, hourlyRate: Number(p.hourlyRate) };
  });
  const podIds = new Set(pods.map((p) => p.id));
  const runs: Run[] = d.runs.map((r) => {
    if (typeof r.id !== 'string' || !podIds.has(r.podId) || !(r.images > 0) || !(r.chunkSize > 0) || !(r.durationSec > 0)) {
      throw new Error('Ungültiger Messlauf-Eintrag.');
    }
    return {
      id: r.id, podId: r.podId, images: Math.round(r.images), chunkSize: Math.round(r.chunkSize),
      durationSec: r.durationSec,
      startTime: typeof r.startTime === 'string' ? r.startTime : undefined,
      endTime: typeof r.endTime === 'string' ? r.endTime : undefined,
      note: r.note ? String(r.note) : undefined,
      createdAt: typeof r.createdAt === 'string' ? r.createdAt : new Date().toISOString(),
    };
  });
  return { version: 1, pods, runs };
}
