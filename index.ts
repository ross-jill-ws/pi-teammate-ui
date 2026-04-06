import index from "./src/index.html";
import { handleApiTeams, handleApiTeamData, handleApiFileContent } from "./src/api/routes";
import { listTeams, getTeamData, getTeamDataHash } from "./src/api/db";

// Track connected WS clients and their subscribed team
interface WsData {
  team: string;
}

// Track last known hash per team for change detection
const teamHashes = new Map<string, string>();

const PORT = Number(process.env.PORT) || 3456;

const server = Bun.serve<WsData>({
  port: PORT,
  routes: {
    "/": index,
    "/team/*": index,
    "/api/teams": handleApiTeams,
    "/api/team-data": handleApiTeamData,
    "/api/file-content": handleApiFileContent,
  },
  websocket: {
    open(ws) {
      const team = ws.data.team;
      ws.subscribe(`team:${team}`);
      // Send initial data immediately
      try {
        const data = getTeamData(team);
        ws.send(JSON.stringify({ type: "team-data", data }));
        teamHashes.set(team, getTeamDataHash(team));
      } catch (e: any) {
        ws.send(JSON.stringify({ type: "error", error: e.message }));
      }
    },
    message(ws, message) {
      // Client can switch teams
      const msg = JSON.parse(String(message));
      if (msg.type === "subscribe" && msg.team) {
        ws.unsubscribe(`team:${ws.data.team}`);
        ws.data.team = msg.team;
        ws.subscribe(`team:${msg.team}`);
        try {
          const data = getTeamData(msg.team);
          ws.send(JSON.stringify({ type: "team-data", data }));
        } catch (e: any) {
          ws.send(JSON.stringify({ type: "error", error: e.message }));
        }
      }
    },
    close(ws) {
      ws.unsubscribe(`team:${ws.data.team}`);
    },
  },
  fetch(req, server) {
    const url = new URL(req.url);

    // WebSocket upgrade
    if (url.pathname === "/ws") {
      const team = url.searchParams.get("team") || listTeams()[0] || "";
      const upgraded = server.upgrade(req, { data: { team } });
      if (upgraded) return undefined;
      return new Response("WebSocket upgrade failed", { status: 400 });
    }

    return new Response("Not Found", { status: 404 });
  },
  development: {
    hmr: true,
    console: true,
  },
});

// Background poller: check all active teams every 2 seconds
setInterval(() => {
  const teams = listTeams();
  for (const team of teams) {
    try {
      const newHash = getTeamDataHash(team);
      const oldHash = teamHashes.get(team);
      if (newHash !== oldHash) {
        teamHashes.set(team, newHash);
        const data = getTeamData(team);
        server.publish(`team:${team}`, JSON.stringify({ type: "team-data", data }));
      }
    } catch {
      // DB might be locked momentarily, skip this tick
    }
  }
}, 2000);

console.log(`🚀 pi-teammate-ui running at http://localhost:${server.port}`);
