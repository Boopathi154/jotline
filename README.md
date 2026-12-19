# JotLine

JotLine is a local-first, full-stack web highlighting and note-taking platform combining a cross-browser Manifest V3 extension (Chrome, Edge, Firefox Desktop, and Firefox for Android), a React web dashboard, and a Spring Boot REST API backed by TiDB Cloud (MySQL).

## Live Links

- **Web Dashboard:** [https://jotline-app.netlify.app](https://jotline-app.netlify.app)
- **Chrome Web Store:** [Install for Chrome](https://chromewebstore.google.com/detail/jotline/mphigamiggapobanbobhibanlkabcmog)
- **Microsoft Edge Add-ons:** [Install for Edge](https://microsoftedge.microsoft.com/addons/detail/kfdjekckcpbaodbcpjcidfihbcfckhnm)
- **Firefox Add-ons (Desktop & Android):** [Install for Firefox](https://addons.mozilla.org/firefox/addon/jotline/)
- **Privacy Policy:** [https://jotline-app.netlify.app/privacy.html](https://jotline-app.netlify.app/privacy.html)

## Key Features

- **Local-First by Default:** Works completely offline right in the browser with no account required; optional Cloud Sync keeps highlights synced across desktop browsers, Firefox for Android, and the web dashboard.
- **Inline Highlighting & Underlining:** Highlight or underline text in 3 customisable colours via the floating toolbar or `Alt+Q`, with optional `Alt+Q` tag inheritance (auto-applies the first *N* tags from your previous highlight).
- **Expandable Note Editors:** Attach inline notes directly to highlights with a resizable webpage popup, or open the full-panel note editor in the side panel for longer notes.
- **Searchable Tags & Library Filters:** Filter highlights across *This Page* or *All Pages* by page, colour, style, or type-to-search tag dropdowns with keyboard navigation.
- **Smart DOM Anchoring:** Uses surrounding prefix/suffix context matching and a `MutationObserver` to reliably restore highlights on dynamic webpages and SPAs.
- **Export, Backup & Account Recovery:** One-click Markdown copy, local JSON import/export backups, and 6-digit email OTP password recovery for Cloud Sync accounts.

## Architecture

```text
[Browser Extension (Chrome / Edge / Firefox MV3)] ──┐
                                                    ├──▶ [Spring Boot REST API (Render)] ──▶ [TiDB Cloud (MySQL)]
[React Web Dashboard (Netlify)] ────────────────────┘                │
                                                                     ▼
                                                          [Brevo Transactional API]
                                                           (Password Reset OTPs)
```

- **`extension/`**: Shared Manifest V3 extension codebase (`content.js`, `background.js`, `sidepanel.html/js`, `api.js`, `highlight.css`) with dedicated Chromium (`manifest.json`) and Firefox/Android (`manifest.firefox.json`) manifests.
- **`web/`**: React + Vite landing page and web dashboard for searching, editing, and managing synced pages, highlights, notes, and tags from any device, plus static `public/privacy.html`.
- **`backend/`**: Java + Spring Boot REST API with JWT authentication, Spring Data JPA/Hibernate persistence, Brevo SMTP API integration for OTP password resets, and origin-pattern CORS rules (`chrome-extension://*`, `moz-extension://*`).

## Tech Stack

- **Backend:** Java, Spring Boot, Spring Security (JWT), Spring Data JPA, Brevo API, Maven, Docker
- **Frontend & Extension:** React, Vite, Vanilla JavaScript, HTML/CSS, Manifest V3 WebExtensions
- **Database & Hosting:** TiDB Cloud (`ap-southeast-1`), Render, Netlify

## Local Setup

### 1. Backend (`backend/`)
Configure your database, JWT, and optional Brevo email credentials via environment variables (`SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`, `JOTLINE_JWT_SECRET`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`) or a local `application-local.properties` file, then run:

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

**Chrome / Edge (Desktop):**
1. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.

**Firefox (Desktop & Android):**
- `extension/` shares a single codebase and includes `manifest.firefox.json` (configured with `gecko` / `gecko_android` settings, popup UI fallback, and mobile touch selection).
- To test or package for Firefox, copy `extension/`, replace `manifest.json` with `manifest.firefox.json`, and load via `about:debugging` or zip for AMO signing.

## Deployment Notes

- Render's free web service spins down after ~15 minutes of inactivity; the extension pre-warms the server in the background when opening Settings and surfaces a clear wake-up status if a cold start takes ~40–50 seconds.
- Netlify builds from the `web` base directory, skipping unnecessary frontend rebuilds on backend-only or extension-only commits.

## Support

For bug reports, feature requests, or account deletion inquiries, reach out at **boopuapps+jotline-support@gmail.com**.
