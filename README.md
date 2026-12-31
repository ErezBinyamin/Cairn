# Cairn

Cairn is a local, dockerized, R-inspired data analysis workbench with a Node.js/Express backend and a modular ES-module frontend organized around **Data**, **Plot**, and **Analyze** panes. It fetches series from FRED or arbitrary HTTP(S) URLs (or accepts uploaded/manual data), evaluates formulas with `math.js`, renders interactive charts with `Chart.js`, and runs OLS/econometric diagnostics in the browser.

## Features

- **Data Pane (`public/data/`)**
  - Add series from **FRED** (via `/api/series/:id`, using `FRED_API_KEY` when set or falling back to `fredgraph.csv`), **CSV** (column-indexed), **JSON** (jq-style path extraction such as `.observations[].date` / `.observations[].value`), file uploads, or manual text.
  - Organize series into draggable folders (with minimize/expand) and inspect/re-parse rows with live previews.
  - Short keys (`a-z`) identify series in formulas; note that the current bundle still uses `nick` in code/examples (`examples/employment.json`, `examples/farming.json`, `public/util/*`, `public/data/pane.js`, `public/plot/pane.js`) pending the `nick` → `label` migration.
- **Plot Pane (`public/plot/`)**
  - Interactive `Chart.js` line chart with range presets (`1Y`, `5Y`, `10Y`, `Max`), formula evaluation (`math.js`), resampling (`orig`, `m`, `q`, `a`), unit transforms (`lin`, `chg`, `pch`, `log`), and calculus modes (`deriv`, `integral`).
  - Slide-over **Edit Graph** drawer with **Edit lines** and **Format** tabs, axis titles, line styling, and the **Spectral7** color palette.
  - Viewport-locked layout (`.plot-locked` in `public/styles.css`) designed to keep the chart inside one window.
- **Analyze Pane (`public/analyze/`)**
  - Multi-model R-style `lm()` formula workbench (`y ~ x1 + log(x2) + ...`) with clickable series chips and a **Run All** comparison runner.
  - Classical OLS and **HC1** heteroskedasticity-robust standard errors (`coeftest` / `hccm`), **Breusch-Pagan** homoskedasticity test (`bptest`), and joint Wald F-tests (`linearHypothesis`).
  - Coefficient dot-and-whisker plot (95% CIs) and blue-to-gray significance tinting on `t value`, `Pr(>|t|)`, and `Sig`.
- **Session Persistence (`public/util/session.js`)**
  - Exports and imports lightweight `SESSION_VERSION: 4` JSON configs describing source inputs and parser paths rather than raw observation dumps, paired with sample workspaces in `examples/employment.json` and `examples/farming.json`.

## Project Structure

```text
├── Dockerfile
├── Makefile
├── docker-compose.yml
├── package.json
├── server.js
├── examples/
│   ├── employment.json
│   └── farming.json
├── public/
│   ├── app.js
│   ├── index.html
│   ├── styles.css
│   ├── analyze/   (pane.html, pane.js)
│   ├── data/      (pane.html, pane.js)
│   ├── plot/      (pane.html, pane.js)
│   └── util/      (constants.js, format.js, parsers.js, series.js, session.js, state.js, stats.js)
└── scripts/
    └── pack-context.sh
```

## Quick Start

### Docker (via `Makefile`)

```bash
make help          # List targets (build, run, rebuild, shell, clean)
FRED_API_KEY=... make run
```

`make run` mounts `server.js` and `public/` read-only on `http://localhost:3000` and tracks image builds with `.build.stamp`.

### Local Node.js

```bash
npm install
PORT=3000 npm start
```

## API Endpoints

- `GET /api/series/:id` — Fetches observations for a FRED series ID (uses `FRED_API_KEY` if configured, otherwise falls back to `fredgraph.csv`).
- `POST /api/fetch-url` — Proxies an HTTP/HTTPS URL and returns raw text for CSV/JSON parsing in the Data pane.

## Context Bundles & Known Rough Edges

- Run `./scripts/pack-context.sh` from the repository root (and keep generated bundle outputs out of Git via `.gitignore`) to generate a Markdown snapshot and zip archive for handoffs.
- **Pending cleanup noted in the snapshot:** `server.js` still prints `FRED Clone`, `public/index.html` uses a generic title, `public/styles.css` contains a duplicate `.plot-stage` block, `public/app.js` references legacy `#regY` / `#regXChecks` checkbox selectors, and `nick` remains in the panes/examples.