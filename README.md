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

<!-- ## Deploying to GitHub Pages

`.github/workflows/deploy.yml` tests, builds, and publishes `dist/` on every push to `main`.

1. Push this repo to GitHub (default branch `main`).
2. In the repo, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow manually from the Actions tab). The site appears at `https://<user>.github.io/<repo>/`.

The build uses relative asset paths (`base: './'`), so it works under the `/<repo>/` sub-path with no configuration. Note that data is stored per site origin, so a backup made on `localhost` is not visible on the deployed site; use Backup → Restore to move it. -->

## Layout

- `src/domain/` — pure logic: cost math, odometer inference, edit-impact analysis, duplicate detection, CSV and JSON backup/import (unit-tested).
- `src/storage/` — IndexedDB access.
- `src/state/` — React context holding cars/purchases; writes go to storage first, then memory.
- `src/components/` — MUI screens and dialogs (Records, Cars, Backup, purchase form).

Mileage assumes a full tank at every fill-up; the app says so on the purchase form, the Records summary, and the About section.

## License

[MIT](LICENSE)
