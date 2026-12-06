# Gas Tracker

A browser-only gas mileage and cost tracker. All data stays in your browser (IndexedDB); nothing is sent over the network. See [REQUIREMENTS.md](REQUIREMENTS.md) for the full spec.

Built with Vite, React, MUI, and TypeScript. Requires Node 20+.

```bash
npm install
npm run dev        # development server
npm run build      # type-check + static bundle in dist/ (deploy to any static host)
npm run preview    # serve the built bundle locally
npm test           # unit tests (Vitest)
```

## Layout

- `src/domain/` — pure logic: cost math, odometer inference, edit-impact analysis, duplicate detection, CSV and JSON backup/import (unit-tested).
- `src/storage/` — IndexedDB access.
- `src/state/` — React context holding cars/purchases; writes go to storage first, then memory.
- `src/components/` — MUI screens and dialogs (Records, Cars, Backup, purchase form).

Mileage assumes a full tank at every fill-up; the app says so on the purchase form, the Records summary, and the About section.
