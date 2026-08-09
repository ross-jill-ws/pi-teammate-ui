import { Database } from "bun:sqlite";
import { join } from "path";
import { homedir } from "os";

const TEAMMATE_DIR = join(homedir(), ".pi", "pi-teammate");

export interface Agent {
  session_id: string;
  agent_name: string;
  description: string;
  provider: string;
  model: string;
  cwd: string;
  status: "available" | "busy" | "inactive";
  last_heartbeat: string;
}

export interface Message {
  message_id: number;
  from_agent: string;
  to_agent: string;
  channel: string;
  task_id: number | null;
  ref_message_id: number | null;
  payload: string;
  created_at: string;
}

export interface AgentCursor {
  session_id: string;
  channel: string;
  last_read_id: number;
}

export interface ParsedPayload {
  event: string;
  intent?: string;
  need_reply?: boolean;
  content?: string;
  detail?: string;
}

export function listTeams(): string[] {
  const fs = require("fs");
  try {
    return fs.readdirSync(TEAMMATE_DIR).filter((d: string) => {
      const dbPath = join(TEAMMATE_DIR, d, "team.db");
      return fs.existsSync(dbPath);
    });
  } catch {
    return [];
  }
}

function getDb(team: string): Database {
  const dbPath = join(TEAMMATE_DIR, team, "team.db");
  try {
    return new Database(dbPath, { readonly: true });
  } catch {
    // The channel DBs are in WAL mode. A readonly connection cannot create
    // the -shm/-wal sidecar files, so it fails once the writing agent has
    // closed and cleaned them up. Fall back to a normal open, which creates
    // the sidecars; we still only run SELECTs.
    return new Database(dbPath);
  }
}

export function getAgents(team: string): Agent[] {
  const db = getDb(team);
  try {
    return db.query("SELECT * FROM agents ORDER BY agent_name").all() as Agent[];
  } finally {
    db.close();
  }
}

export function getMessages(team: string, limit = 100): Message[] {
  const db = getDb(team);
  try {
    return db.query("SELECT * FROM messages ORDER BY message_id DESC LIMIT ?").all(limit) as Message[];
  } finally {
    db.close();
  }
}

export function getCursors(team: string): AgentCursor[] {
  const db = getDb(team);
  try {
    return db.query("SELECT * FROM agent_cursors").all() as AgentCursor[];
  } finally {
    db.close();
  }
}

export function getTeamData(team: string) {
  const db = getDb(team);
  try {
    const agents = db.query("SELECT * FROM agents ORDER BY agent_name").all() as Agent[];
    const rawMessages = db.query("SELECT * FROM messages ORDER BY message_id ASC").all() as Message[];
    const cursors = db.query("SELECT * FROM agent_cursors").all() as AgentCursor[];

    // Build session_id -> agent_name lookup
    const idToName = new Map<string, string>();
    for (const a of agents) {
      idToName.set(a.session_id, a.agent_name);
    }

    // Resolve from_agent/to_agent UUIDs to names
    const messages = rawMessages.map((m) => ({
      ...m,
      from_agent: idToName.get(m.from_agent) || m.from_agent,
      to_agent: m.to_agent ? (idToName.get(m.to_agent) || m.to_agent) : "all",
    }));

    return { agents, messages, cursors };
  } finally {
    db.close();
  }
}

export function getTeamDataHash(team: string): string {
  const db = getDb(team);
  try {
    const agentHash = db.query("SELECT COUNT(*) as c, MAX(last_heartbeat) as lh, GROUP_CONCAT(status) as s FROM agents").get() as any;
    const msgHash = db.query("SELECT COUNT(*) as c, MAX(message_id) as m FROM messages").get() as any;
    const cursorHash = db.query("SELECT GROUP_CONCAT(last_read_id) as c FROM agent_cursors").get() as any;
    return JSON.stringify({ a: agentHash, m: msgHash, c: cursorHash });
  } finally {
    db.close();
  }
}
