# Next Bottle — Cocktail Unlocker

Discover which single bottle to buy next to unlock the most craft cocktails from your home bar.

## Setup

```bash
npm install
npm run dev
```

### Scripts

- `npm run dev` — Start the Vite development server
- `npm run build` — Build production bundle to `dist/`
- `npm run preview` — Preview the production build locally
- `npm test` — Run analyzer unit tests (`node --test src/lib/analyzer.test.js`)

## Bottle Scanner (Gemini API)

The in-app camera bottle scanner uses the Gemini Vision API to identify bottles and match them to your home bar inventory:

1. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
2. Add your Gemini API key to `.env.local`:
   ```env
   VITE_GEMINI_API_KEY=your_api_key_here
   ```
   Alternatively, you can paste a key directly in-app for local testing (stored only in your browser's `localStorage`), or try the built-in Demo Scan mode without a key.
3. `.env.local` is ignored by Git so your key is never pushed to GitHub. Scanned bottles are staged locally in browser storage (`pending_db`) until a backend database is connected.

## Collaboration Workflow

1. Pull the latest `main` before starting new work:
   ```bash
   git checkout main && git pull
   ```
2. Create a short-lived feature branch:
   ```bash
   git checkout -b feat/your-feature
   ```
3. Format code with Prettier (`.prettierrc` is shared across the repo) and run `npm test` + `npm run build` before opening a Pull Request.
4. Merge PRs into `main` (squash or merge commit) to trigger an automatic deployment.

## GitHub Pages Deployment

Deployment is automated via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) on every push to `main`:

1. Push this repository to GitHub with `main` as the default branch.
2. In your repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Every push to `main` builds the Vite app (`base: './'`) and publishes `dist/` to GitHub Pages.
