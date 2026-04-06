# pi-teammate-ui

Real-time web UI for visualizing **pi-teammate** agent teams. Auto-discovers
teams from `~/.pi/pi-teammate/*/team.db`, polls SQLite every 2 seconds, and
pushes changes to the browser via WebSocket.

## Features

- 🎨 **Agent roster** with colored cards, status indicators, session IDs
- 📊 **Message timeline** — each message rendered as `[from] → event → [to]`
- 🔍 **Filters** — by agent (with sender/receiver toggle) and event types
- 🔗 **URL persistence** — filters survive hard refreshes
- 🌓 **Light/dark themes**
- ✨ **Fly-in animation** for new messages
- 🖱️ **Click a message** to see full payload + detail file viewer
- 📱 **Responsive** — grid layout adapts from 1 to 5+ columns

## Quick start (via npx)

```bash
npx pi-teammate-ui
```

Then open <http://localhost:3456>.

### Options

```bash
npx pi-teammate-ui --port 4000
npx pi-teammate-ui --help
```

### Requirements

- **[Bun](https://bun.sh)** must be installed (the server uses `bun:sqlite`,
  `Bun.serve`, and Bun's HTML bundler). If you don't have it:

  ```bash
  curl -fsSL https://bun.sh/install | bash
  ```

## Development

```bash
bun install
bun run dev     # with HMR
bun run start   # production
```

## Architecture

- **Backend** — `Bun.serve` with WebSocket; reads `team.db` via `bun:sqlite`
  in read-only mode; background poller hashes the DB state and publishes
  changes to subscribed clients only when data actually changes.
- **Frontend** — React 19 + React Router v7, bundled on-the-fly by Bun's
  HTML importer. All filters synced to URL query params via `useSearchParams`.

## Project structure

```
index.ts                  # Bun server + WebSocket
bin/cli.cjs               # Node launcher (for npx)
src/
├── api/
│   ├── db.ts             # SQLite reader + change-hash
│   └── routes.ts         # /api/teams, /api/team-data, /api/file-content
├── components/
│   ├── App.tsx           # Top-level layout
│   ├── TeamDiagram.tsx   # Agent roster + message timeline + filters
│   └── MessageModal.tsx  # Click-to-open detail modal
├── hooks/
│   ├── useTeamSocket.ts  # WebSocket auto-reconnect
│   └── useTheme.ts       # Dark/light toggle persisted to localStorage
├── eventTheme.ts         # Shared event color mapping
└── styles/
    ├── global.css        # CSS variables for light/dark themes
    └── flow.css          # Component styles
```

## License

MIT
