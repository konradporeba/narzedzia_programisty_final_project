# Calorie Intake Calculator

A simple, frontend-only web app to track daily calorie intake. No build step, no dependencies, no backend — all data is saved in your browser's `localStorage`.

## Features

- Set a daily calorie goal
- Add foods with name (optional), calories, and meal (Breakfast / Lunch / Dinner / Snack)
- See total consumed, remaining (or over) calories, and a progress bar
- Remove individual entries or reset the day
- Entries are kept per day (local date) and persist across reloads
- Light/dark theme follows your system setting; responsive layout

## Run

Open `index.html` directly in a browser, or serve the folder with any static server, e.g.:

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

## Files

- `index.html` — page structure
- `style.css` — styling
- `app.js` — app logic (vanilla JS, no frameworks)

## Docker (AMD64 / x86_64 Ubuntu)

A `Dockerfile` builds an image on **Ubuntu 24.04 (linux/amd64, x86_64)** that serves the app with nginx on port 80. No build step for the frontend.

### Build

On an x86_64 (amd64) Ubuntu machine, a plain build is enough:

```sh
docker build -t calorie-app .
```

To target amd64 explicitly (or cross-build from another host) with buildx:

```sh
docker buildx create --use --name amd-builder                  # one-time
docker buildx build --platform linux/amd64 -t calorie-app:amd64 --load .
```

(Cross-building amd64 from a non-x86 host additionally needs QEMU once:
`docker run --privileged --rm tonistiigi/binfmt --install all`.)

### Run

```sh
docker run --rm -p 8080:80 calorie-app
# open http://localhost:8080
```

### GitHub Actions

`.github/workflows/docker-amd64.yml` builds `linux/amd64` on `ubuntu-latest` (x86_64) runners with buildx,
applies automatic image tags, and pushes to GitHub Container Registry (`ghcr.io/<owner>/<repo>`):

- **Push to `main`** → `latest`, short-sha, branch tags, pushed to GHCR
- **Git tag `v*`** → semver tags (e.g. `1.0.0`), pushed to GHCR
- **Pull request** → build only (verifies it builds), no push
- **Manual** → `workflow_dispatch`

Pushing uses the automatic `GITHUB_TOKEN` with `packages: write`; no extra secrets are needed.
To push to Docker Hub instead, swap `REGISTRY`, `IMAGE_NAME`, and add a `DOCKERHUB_TOKEN` secret.
