# JotLine

JotLine is a full-stack web highlighting and note-syncing platform combining a cross-browser Manifest V3 extension (Chrome desktop and Firefox desktop/Android), a React web dashboard, and a Spring Boot REST API backed by a cloud MySQL database.

## Live Deployment

- **Web Dashboard:** [https://jotline-app.netlify.app](https://jotline-app.netlify.app)
- **Backend API:** [https://jotline-backend.onrender.com/api](https://jotline-backend.onrender.com/api)

## Features

- **Inline Web Highlighting & Underlining:** Highlight or underline text directly on webpages with customizable 3-colour palettes, inline notes, and tags.
- **Cross-Browser & Cross-Device Sync:** Sync highlights automatically between the browser extension (desktop Chrome, desktop Firefox, and Firefox for Android with touch-selection support) and the React web dashboard via JWT-authenticated REST APIs.
- **Smart DOM Anchoring & Restoration:** Uses prefix/suffix context matching and a `MutationObserver` to re-apply highlights reliably on dynamic pages and SPAs.
- **Library Management & Export:** Search and filter by page, style, colour, or tag; copy filtered highlights as Markdown; export/import local JSON backups.

## Architecture

```text
[Browser Extension (Chrome / Firefox MV3)] ──┐
                                             ├──▶ [Spring Boot REST API (Render)] ──▶ [TiDB Cloud (MySQL)]
[React Web Dashboard (Netlify)] ─────────────┘
```

- **`extension/`**: Shared Manifest V3 extension codebase (`content.js`, `background.js`, `sidepanel.html/js`, `api.js`, `highlight.css`) with dedicated Chrome (`manifest.json`) and Firefox/Android (`manifest.firefox.json`) manifests.
- **`web/`**: React + Vite web dashboard for searching, reviewing, and managing saved pages, highlights, notes, and tags from any device.
- **`backend/`**: Java + Spring Boot REST API with JWT authentication, Spring Data JPA/Hibernate persistence, and origin-pattern CORS rules for web and extension origins (`chrome-extension://*`, `moz-extension://*`).

## Tech Stack

- **Backend:** Java, Spring Boot, Spring Security (JWT), Spring Data JPA, Maven, Docker
- **Frontend & Extension:** React, Vite, JavaScript, HTML/CSS, Manifest V3 WebExtensions
- **Database & Hosting:** TiDB Cloud (`ap-southeast-1`), Render, Netlify

## Local Setup

### 1. Backend (`backend/`)
Configure your database and JWT credentials via environment variables (`SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`, `JOTLINE_JWT_SECRET`) or a local `application-local.properties` file, then run:

```bash
cd backend
./mvnw spring-boot:run
```

### 2. Web Dashboard (`web/`)
Set `VITE_API_BASE_URL` (`http://localhost:8080/api` for local development or `https://jotline-backend.onrender.com/api` for production), then run:

```bash
cd web
npm install
npm run dev
```

### 3. Browser Extension (`extension/`)

**Chrome (Desktop):**
1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.

**Firefox (Desktop & Android):**
- `extension/` shares a single codebase and includes `manifest.firefox.json` (configured with `gecko` / `gecko_android` settings, popup UI fallback, and mobile touch selection).
- To package for Firefox or Firefox for Android, copy `extension/`, replace `manifest.json` with `manifest.firefox.json`, and zip the contents for temporary loading (`about:debugging`) or AMO signing (`.xpi`).

## Deployment Notes

- Render's free web service spins down after ~15 minutes of inactivity, so the first request after an idle gap may take ~40–50 seconds to wake up.
- Netlify builds from the `web` base directory, so commits that only modify `backend/` or `extension/` skip unnecessary frontend rebuilds.