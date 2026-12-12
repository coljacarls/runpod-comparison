# RunPod Bildkosten-Vergleich

PWA zum Vergleich der Kosten pro generiertem Bild auf verschiedenen RunPod Pods.
Alle Daten liegen im Local Storage des Browsers (Export/Import als JSON möglich).

**Formel:** Kosten pro Bild = Stundenpreis × Stunden ÷ Bilder. Mehrere Läufe eines Pods
werden gewichtet zusammengefasst; optional getrennt nach Chunk-Größe.

## Lokal starten

```bash
npm install
npm run dev        # Entwicklungsserver
npm test           # Unit-Tests
npm run build      # Produktions-Build nach dist/
npm run preview    # Build lokal ansehen (inkl. Service Worker)
```

`dist/` ist eine rein statische Seite und kann auf jedem Webserver liegen.
Für die Installation als PWA muss sie über **HTTPS** (oder `localhost`) ausgeliefert werden.

## Deployment

### GitHub Pages
Repo nach GitHub pushen, unter *Settings → Pages → Source* „GitHub Actions“ wählen.
Der Workflow `.github/workflows/pages.yml` baut und veröffentlicht bei jedem Push auf `main`.

### Docker (z. B. Homeserver)
```bash
docker compose up -d --build   # App läuft auf Port 8080
```
Dann im Reverse Proxy die Domain (z. B. `runpod.home.example.de`) mit HTTPS auf Port 8080 zeigen lassen.
