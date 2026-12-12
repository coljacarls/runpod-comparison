export interface Pod {
  id: string;
  name: string;
  /** Kosten pro Stunde in USD */
  hourlyRate: number;
}

export interface Run {
  id: string;
  podId: string;
  images: number;
  chunkSize: number;
  /** Dauer in Sekunden */
  durationSec: number;
  /** Optional: Start-/End-Uhrzeit (hh:mm), falls die Dauer daraus berechnet wurde */
  startTime?: string;
  endTime?: string;
  note?: string;
  createdAt: string;
}

export interface AppData {
  version: 1;
  pods: Pod[];
  runs: Run[];
}
