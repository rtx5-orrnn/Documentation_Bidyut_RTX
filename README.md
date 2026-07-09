# RTX5 Platform — Architecture & Audit Dashboard

A premium, **self-contained, zero-build, offline** interactive documentation dashboard for the
RTX5 multi-broker trading platform. Every panel is rendered from the real static-audit JSON in
`generated-data/` — there is no backend, no npm build, and no mocked data.

---

## How to open

**Just double-click `index.html`.** It opens in any modern browser and works fully offline
(`file://`). All audit data is bundled into `data/data.js` and assigned to a global
(`window.__RTX5_AUDIT__`), so the dashboard never uses `fetch()` and there is no CORS issue.

### Optional: serve over HTTP

Some browsers apply stricter ES-module rules; if a panel looks blank when launched via `file://`,
serve the folder over a tiny static server (still no build step):

```bash
# Option A — Node (npx, no install)
npx serve .

# Option B — Python 3
python -m http.server 8000
# then open http://localhost:8000
```

Either way, open `index.html` (or the served root). Nothing is written to disk by the dashboard;
all "Export" buttons trigger client-side downloads only.

---

## What's inside

| Section | Source audit file(s) |
|---|---|
| Executive Overview | `metrics.json`, `security-observations.json` |
| Broker / Super Admin / Global Architecture | `architecture.json` (broker / superadmin / global) |
| Backend Services | `backend-broker-services.json` |
| API Explorer | `backend-broker-api.json` |
| WebSocket Explorer | `backend-broker-websocket.json` |
| FIX / Feeds / gRPC | `backend-broker-fix-feed.json` |
| Database (+ ERD) | `backend-broker-database.json`, `database-erd.json`, `diagrams/erd.mmd` |
| Redis / NATS / Queues / Workers | `backend-broker-redis-nats-queues.json` |
| Dependency Graph | `dependencies.json` |
| Frontend Analysis | `frontend-admin.json`, `frontend-manager.json`, `frontend-superadmin.json`, `frontend-webterminal-core.json`, `frontend-webterminal-consumption.json` |
| Authentication & RBAC | `backend-broker-auth-security.json` |
| Infrastructure | `backend-broker-infra.json` |
| Security Observations | `security-observations.json` |
| Coverage Report | `coverage-review.json` |
| Global Search | `search-index.json` (1,266 entities) |

> **Scope note:** SuperAdmin (`:8102` control plane + `:9000` license server) is *out of review scope*
> per project policy, but its audit files exist, so it is shown clearly tagged for completeness.
> All secret **values are redacted** in the source audit — only variable names are present.

---

## Features

- **Dark enterprise UI** — sidebar nav, sticky topbar, stat cards, smooth CSS transitions.
- **Interactive graphs** (Cytoscape): broker, super-admin, global architecture, and the unified
  dependency graph. Click a node to highlight its neighborhood; dangling frontend→endpoint edges
  are dashed red.
- **Charts** (Chart.js): LOC per repo, APIs by surface, observations by severity/category, backend
  languages.
- **ERD & flow diagrams** (Mermaid): rendered from `diagrams/erd.mmd`.
- **Global fuzzy search** (Fuse.js): press `/` anywhere, jump to any entity.
- **Searchable / sortable / filterable tables** with expandable detail rows (APIs, tables,
  security observations, etc.).
- **Export**: every section can download its underlying JSON, and most tables also offer CSV.

---

## File layout

```
RTX5_Documentation/
├── index.html              ← entry point (double-click this)
├── README.md
├── assets/
│   ├── css/styles.css       ← hand-written premium theme
│   ├── js/
│   │   ├── app.js           ← nav + router + boot (ES module)
│   │   ├── views.js         ← all 16 section renderers
│   │   ├── graph.js         ← Cytoscape rendering
│   │   ├── search.js        ← Fuse.js global search
│   │   └── util.js          ← DOM/format/export/table/icon helpers
│   └── vendor/              ← offline UMD builds (no CDN required)
│       ├── cytoscape.min.js
│       ├── chart.umd.min.js
│       ├── fuse.min.js
│       └── mermaid.min.js
├── data/
│   ├── data.js              ← bundles all audit JSON into window.__RTX5_AUDIT__
│   └── *.json               ← raw copies of every audit file (for export)
├── diagrams/                ← Mermaid sources (.mmd)
└── generated-data/          ← the original static-audit JSON (source of truth)
```

To regenerate `data/data.js` after editing any file in `generated-data/`, re-run the bundling step
that reads every `generated-data/*.json` plus `diagrams/*.mmd` and writes the global assignment.

---

## Offline vendoring & CDN fallback

The four libraries in `assets/vendor/` are real UMD builds downloaded for offline use, so the
dashboard needs **no internet connection**:

- `cytoscape.min.js` 3.30.2 — architecture & dependency graphs
- `chart.umd.min.js` 4.4.4 — metrics charts
- `fuse.min.js` 7.0.0 — global search
- `mermaid.min.js` 10.9.1 — ERD / flow diagrams

All four downloaded successfully during generation; **no CDN fallback was needed.** If you ever
delete one of the vendor files, the corresponding section degrades gracefully (it shows a "library
unavailable" notice rather than breaking the page). To restore via CDN instead of the local copy,
replace the relevant `<script src="assets/vendor/…">` tag in `index.html` with its CDN equivalent,
e.g. `https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js`.

---

## Integrity / methodology

This dashboard is a **read-only static-audit viewer**. It does not connect to any database, NATS,
Redis, MT5, broker, or network service. Every number and string traces back to an audit JSON file;
absent data is shown as an explicit "No data found in audit" state rather than fabricated.
