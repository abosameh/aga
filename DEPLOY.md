# Deployment

This project is fully static and deploys to GitHub Pages as-is — no build step, no
environment variables, no backend. All paths are relative, so it works both at the
repo root (`user.github.io/aga-v2/`) and under a custom domain.

## Option A — GitHub Actions (recommended, auto-deploy)

The workflow in `.github/workflows/deploy-pages.yml` deploys automatically on every
push to `main`. Steps:

1. Push this folder to a GitHub repo (e.g. `aga-v2`).
2. Repo → **Settings → Pages** → Source: **GitHub Actions**.
3. Done — every `git push` deploys automatically.

## Option B — no workflow (manual)

1. Repo → **Settings → Pages** → Source: **Deploy from a branch** → `main` → `/ (root)`.
2. Push the files; Pages serves them after a minute or two.

## After deploying

- The app is served under `https://<user>.github.io/<repo>/` — no changes needed
  because every `href`/`src` is relative.
- If you later add a custom domain: **Settings → Pages → Custom domain** and add the
  `CNAME` record at your DNS provider.

## Local preview (identical to Pages)

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

## Notes

- `index.html` is the landing page; pages `page1..page7.html` are the sheets/invoices.
- Regenerate sheets after editing `js/config.js`:
  `node scripts/generate-pages.js` (needs Node.js only at dev time — the deployed
  site is pure HTML/CSS/JS).
- The workflow runs `npm test` and publishes an allowlist (`_site/`), so repo
  internals (`scripts/`, `electron/`, `pages/`, `aga-local/`) are never deployed.
- Offline saves use `localStorage` in the browser (per origin — each visitor's own
  browser). Cloud sync via Firestore is in `js/cloud.js` (see `README.md`).
