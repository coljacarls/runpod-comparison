import './style.css';
import type { AppData, Pod, Run } from './model';
import { load, save, newId, validate } from './store';
import { compare, costPerImage, durationFromTimes, formatDuration, parseDuration, runCost } from './calc';

let data: AppData = load();

const $ = <T extends Element>(sel: string) => document.querySelector(sel) as T;
const podForm = $<HTMLFormElement>('#pod-form');
const runForm = $<HTMLFormElement>('#run-form');
const byChunk = $<HTMLInputElement>('#by-chunk');

const usd = (v: number, digits = 5) =>
  Number.isFinite(v) ? '$' + v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : '–';
const num = (v: number, digits = 0) =>
  Number.isFinite(v) ? v.toLocaleString('de-DE', { maximumFractionDigits: digits }) : '–';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function commit() {
  save(data);
  render();
}

function toast(msg: string) {
  const el = $<HTMLDivElement>('#toast');
  el.textContent = msg;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 2500);
}

function podById(id: string): Pod | undefined {
  return data.pods.find((p) => p.id === id);
}

/* ---------- Pods ---------- */

podForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(podForm);
  const name = String(f.get('name')).trim();
  const rate = parseFloat(String(f.get('rate')).replace(',', '.'));
  if (!name || !(rate >= 0)) return;
  const id = String(f.get('id'));
  if (id) {
    const pod = podById(id);
    if (pod) Object.assign(pod, { name, hourlyRate: rate });
  } else {
    data.pods.push({ id: newId(), name, hourlyRate: rate });
  }
  resetForm(podForm, 'Pod hinzufügen');
  commit();
});

function editPod(pod: Pod) {
  (podForm.elements.namedItem('id') as HTMLInputElement).value = pod.id;
  (podForm.elements.namedItem('name') as HTMLInputElement).value = pod.name;
  (podForm.elements.namedItem('rate') as HTMLInputElement).value = String(pod.hourlyRate);
  setEditing(podForm, 'Pod speichern');
}

function deletePod(pod: Pod) {
  const count = data.runs.filter((r) => r.podId === pod.id).length;
  const msg = count
    ? `Pod „${pod.name}“ und ${count} zugehörige Messläufe löschen?`
    : `Pod „${pod.name}“ löschen?`;
  if (!confirm(msg)) return;
  data.pods = data.pods.filter((p) => p.id !== pod.id);
  data.runs = data.runs.filter((r) => r.podId !== pod.id);
  commit();
}

function renderPods() {
  const list = $<HTMLUListElement>('#pod-list');
  list.innerHTML = data.pods.length
    ? data.pods.map((p) => `
      <li>
        <span class="name">${esc(p.name)}</span>
        <span class="muted">${usd(p.hourlyRate, 3)} / h</span>
        <span class="spacer"></span>
        <button class="icon" data-edit="${p.id}" title="Bearbeiten">✎</button>
        <button class="icon danger" data-del="${p.id}" title="Löschen">✕</button>
      </li>`).join('')
    : '<li class="empty">Noch keine Pods angelegt.</li>';

  const select = runForm.elements.namedItem('podId') as HTMLSelectElement;
  const current = select.value;
  select.innerHTML = data.pods.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  if (data.pods.some((p) => p.id === current)) select.value = current;
  runForm.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled = data.pods.length === 0;
}

$<HTMLUListElement>('#pod-list').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  const pod = podById(btn.dataset.edit ?? btn.dataset.del ?? '');
  if (!pod) return;
  btn.dataset.edit ? editPod(pod) : deletePod(pod);
});

/* ---------- Läufe ---------- */

type TimeMode = 'duration' | 'clock';
const field = (n: string) => runForm.elements.namedItem(n) as HTMLInputElement;

function timeMode(): TimeMode {
  return (runForm.querySelector<HTMLInputElement>('input[name=timeMode]:checked')?.value ?? 'duration') as TimeMode;
}

function setTimeMode(mode: TimeMode) {
  runForm.querySelector<HTMLInputElement>(`input[name=timeMode][value=${mode}]`)!.checked = true;
  runForm.querySelectorAll<HTMLElement>('[data-mode]').forEach((el) => (el.hidden = el.dataset.mode !== mode));
  field('duration').required = mode === 'duration';
  field('start').required = field('end').required = mode === 'clock';
  updateDurationPreview();
}

/** Ermittelt die Dauer je nach Modus; null = ungültig */
function currentDuration(): { sec: number | null; startTime?: string; endTime?: string } {
  if (timeMode() === 'clock') {
    const startTime = field('start').value;
    const endTime = field('end').value;
    return { sec: durationFromTimes(startTime, endTime), startTime, endTime };
  }
  return { sec: parseDuration(field('duration').value) };
}

function updateDurationPreview() {
  const out = runForm.querySelector<HTMLElement>('.calc-duration')!;
  const mode = timeMode();
  const filled = mode === 'clock' ? field('start').value && field('end').value : field('duration').value.trim();
  if (!filled) { out.textContent = ''; return; }
  const { sec, startTime, endTime } = currentDuration();
  if (sec === null) { out.textContent = 'Ungültige Angabe'; return; }
  const overnight = mode === 'clock' && endTime! < startTime! ? ' (über Mitternacht)' : '';
  out.textContent = `= ${formatDuration(sec)} h${overnight}`;
}

runForm.querySelectorAll<HTMLInputElement>('input[name=timeMode]').forEach((r) =>
  r.addEventListener('change', () => setTimeMode(timeMode())));
for (const n of ['duration', 'start', 'end']) {
  field(n).addEventListener('input', (e) => {
    (e.target as HTMLInputElement).setCustomValidity('');
    updateDurationPreview();
  });
}

runForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(runForm);
  const mode = timeMode();
  const { sec, startTime, endTime } = currentDuration();
  if (sec === null) {
    const input = mode === 'clock' ? field('end') : field('duration');
    input.setCustomValidity(mode === 'clock'
      ? 'Start und Ende müssen gültige, unterschiedliche Uhrzeiten sein.'
      : 'Bitte eine gültige Dauer eingeben, z. B. 01:20:00 oder 12:30');
    input.reportValidity();
    return;
  }
  const values = {
    podId: String(f.get('podId')),
    images: parseInt(String(f.get('images')), 10),
    chunkSize: parseInt(String(f.get('chunk')), 10),
    durationSec: sec,
    startTime: mode === 'clock' ? startTime : undefined,
    endTime: mode === 'clock' ? endTime : undefined,
    note: String(f.get('note')).trim() || undefined,
  };
  if (!podById(values.podId) || !(values.images > 0) || !(values.chunkSize > 0)) return;

  const id = String(f.get('id'));
  if (id) {
    const run = data.runs.find((r) => r.id === id);
    if (run) Object.assign(run, values);
  } else {
    data.runs.push({ id: newId(), createdAt: new Date().toISOString(), ...values });
  }
  // Pod, Chunk-Größe und Eingabemodus stehen lassen, damit weitere Läufe schnell erfasst sind
  resetForm(runForm, 'Lauf speichern');
  (runForm.elements.namedItem('podId') as HTMLSelectElement).value = values.podId;
  field('chunk').value = String(values.chunkSize);
  setTimeMode(mode);
  commit();
  toast('Messlauf gespeichert');
});

function editRun(run: Run) {
  const el = (n: string) => runForm.elements.namedItem(n) as HTMLInputElement;
  el('id').value = run.id;
  el('podId').value = run.podId;
  el('images').value = String(run.images);
  el('chunk').value = String(run.chunkSize);
  el('duration').value = formatDuration(run.durationSec);
  el('start').value = run.startTime ?? '';
  el('end').value = run.endTime ?? '';
  setTimeMode(run.startTime && run.endTime ? 'clock' : 'duration');
  el('note').value = run.note ?? '';
  setEditing(runForm, 'Änderung speichern');
  runForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function renderRuns() {
  const table = $<HTMLTableElement>('#run-table');
  const runs = [...data.runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!runs.length) {
    table.innerHTML = '<tbody><tr><td class="empty">Noch keine Messläufe erfasst.</td></tr></tbody>';
    return;
  }
  table.innerHTML = `
    <thead><tr>
      <th>Datum</th><th>Pod</th><th class="r">Bilder</th><th class="r">Chunk</th>
      <th class="r">Dauer</th><th class="r">Kosten</th><th class="r">pro Bild</th><th>Notiz</th><th></th>
    </tr></thead>
    <tbody>${runs.map((r) => {
      const pod = podById(r.podId)!;
      return `<tr>
        <td>${new Date(r.createdAt).toLocaleDateString('de-DE')}</td>
        <td>${esc(pod.name)}</td>
        <td class="r">${num(r.images)}</td>
        <td class="r">${num(r.chunkSize)}</td>
        <td class="r mono" title="${r.startTime ? `${r.startTime}–${r.endTime} Uhr` : ''}">${formatDuration(r.durationSec)}${r.startTime ? `<small class="muted block">${r.startTime}–${r.endTime}</small>` : ''}</td>
        <td class="r">${usd(runCost(r, pod), 3)}</td>
        <td class="r strong">${usd(costPerImage(r, pod))}</td>
        <td class="muted">${esc(r.note ?? '')}</td>
        <td class="nowrap">
          <button class="icon" data-edit="${r.id}" title="Bearbeiten">✎</button>
          <button class="icon danger" data-del="${r.id}" title="Löschen">✕</button>
        </td>
      </tr>`;
    }).join('')}</tbody>`;
}

$<HTMLTableElement>('#run-table').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest('button');
  if (!btn) return;
  const run = data.runs.find((r) => r.id === (btn.dataset.edit ?? btn.dataset.del));
  if (!run) return;
  if (btn.dataset.edit) return editRun(run);
  if (confirm('Diesen Messlauf löschen?')) {
    data.runs = data.runs.filter((r) => r.id !== run.id);
    commit();
  }
});

/* ---------- Vergleich ---------- */

byChunk.checked = localStorage.getItem('runpod-vergleich:byChunk') === '1';
byChunk.addEventListener('change', () => {
  localStorage.setItem('runpod-vergleich:byChunk', byChunk.checked ? '1' : '0');
  renderCompare();
});

function renderCompare() {
  const el = $<HTMLDivElement>('#compare');
  const rows = compare(data.pods, data.runs, byChunk.checked);
  if (!rows.length) {
    el.innerHTML = '<p class="empty">Lege Pods an und erfasse Messläufe, dann erscheint hier der Vergleich.</p>';
    return;
  }
  const best = rows[0].costPerImage;
  const max = Math.max(...rows.map((r) => r.costPerImage));
  el.innerHTML = `
    <div class="bars">${rows.map((r, i) => `
      <div class="bar-row ${i === 0 ? 'best' : ''}">
        <div class="bar-label">
          <span class="name">${esc(r.pod.name)}</span>
          ${r.chunkSize !== null ? `<span class="chip">Chunk ${r.chunkSize}</span>` : ''}
          ${i === 0 ? '<span class="chip best">günstigste</span>' : ''}
        </div>
        <div class="bar-track"><div class="bar" style="width:${(r.costPerImage / max) * 100}%"></div></div>
        <div class="bar-value">${usd(r.costPerImage)}
          <small>${i === 0 ? '' : '+' + num(((r.costPerImage - best) / best) * 100, 1) + ' %'}</small>
        </div>
      </div>`).join('')}
    </div>
    <div class="table-wrap"><table>
      <thead><tr>
        <th>Pod</th>${byChunk.checked ? '<th class="r">Chunk</th>' : ''}<th class="r">$/h</th><th class="r">Läufe</th>
        <th class="r">Bilder</th><th class="r">Zeit gesamt</th><th class="r">Sek./Bild</th>
        <th class="r">Bilder/h</th><th class="r">Kosten gesamt</th><th class="r">pro Bild</th><th class="r">pro 1.000 Bilder</th>
      </tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td>${esc(r.pod.name)}</td>${byChunk.checked ? `<td class="r">${r.chunkSize}</td>` : ''}
        <td class="r">${usd(r.pod.hourlyRate, 3)}</td>
        <td class="r">${r.runs}</td>
        <td class="r">${num(r.images)}</td>
        <td class="r mono">${formatDuration(r.durationSec)}</td>
        <td class="r">${num(r.secPerImage, 2)}</td>
        <td class="r">${num(r.imagesPerHour, 1)}</td>
        <td class="r">${usd(r.totalCost, 3)}</td>
        <td class="r strong">${usd(r.costPerImage)}</td>
        <td class="r">${usd(r.costPerImage * 1000, 2)}</td>
      </tr>`).join('')}</tbody>
    </table></div>
    <p class="hint">Kosten pro Bild = Stundenpreis × Stunden ÷ Bilder. Mehrere Läufe werden gewichtet zusammengefasst (Gesamtkosten ÷ Gesamtbilder).</p>`;
}

/* ---------- Formular-Helfer ---------- */

function setEditing(form: HTMLFormElement, label: string) {
  form.querySelector<HTMLButtonElement>('button[type=submit]')!.textContent = label;
  form.querySelector<HTMLButtonElement>('[data-cancel]')!.hidden = false;
  form.classList.add('editing');
}

function resetForm(form: HTMLFormElement, label: string) {
  form.reset();
  (form.elements.namedItem('id') as HTMLInputElement).value = '';
  form.querySelector<HTMLButtonElement>('button[type=submit]')!.textContent = label;
  form.querySelector<HTMLButtonElement>('[data-cancel]')!.hidden = true;
  form.classList.remove('editing');
}

podForm.querySelector('[data-cancel]')!.addEventListener('click', () => resetForm(podForm, 'Pod hinzufügen'));
runForm.querySelector('[data-cancel]')!.addEventListener('click', () => {
  const mode = timeMode();
  resetForm(runForm, 'Lauf speichern');
  setTimeMode(mode);
});

/* ---------- Export / Import ---------- */

$<HTMLButtonElement>('#export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `runpod-vergleich-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

$<HTMLInputElement>('#import').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const imported = validate(JSON.parse(await file.text()));
    if (!confirm(`${imported.pods.length} Pods und ${imported.runs.length} Messläufe importieren? Die aktuellen Daten werden ersetzt.`)) return;
    data = imported;
    commit();
    toast('Import erfolgreich');
  } catch (err) {
    alert('Import fehlgeschlagen: ' + (err instanceof Error ? err.message : String(err)));
  }
});

/* ---------- PWA ---------- */

let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as typeof installPrompt;
  $<HTMLButtonElement>('#install').hidden = false;
});
$<HTMLButtonElement>('#install').addEventListener('click', async () => {
  await installPrompt?.prompt();
  installPrompt = null;
  $<HTMLButtonElement>('#install').hidden = true;
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}

// Änderungen aus anderen Tabs übernehmen
window.addEventListener('storage', (e) => {
  if (e.key === 'runpod-vergleich:v1') {
    data = load();
    render();
  }
});

function render() {
  renderPods();
  renderRuns();
  renderCompare();
}

render();
setTimeMode('duration');
