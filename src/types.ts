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

export interface TeamData {
  agents: Agent[];
  messages: Message[];
  cursors: AgentCursor[];
}
