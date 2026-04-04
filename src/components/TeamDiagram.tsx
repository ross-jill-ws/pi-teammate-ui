import React, { useEffect, useRef } from "react";
import type { TeamData, Message, ParsedPayload, Agent } from "../types";

const AGENT_COLORS = [
  "#7c6af6", "#f472b6", "#60a5fa", "#fb923c",
  "#4ade80", "#e879f9", "#2dd4bf", "#f87171",
  "#a78bfa", "#facc15",
];

const STATUS_COLORS: Record<string, string> = {
  available: "#4ade80",
  busy: "#facc15",
  inactive: "#f87171",
};

const EVENT_THEME: Record<string, { bg: string; text: string; border: string }> = {
  task_req:     { bg: "#1e3a5f", text: "#60a5fa", border: "#3b82f6" },
  task_ack:     { bg: "#1a3a2a", text: "#4ade80", border: "#22c55e" },
  task_done:    { bg: "#1a3a2a", text: "#4ade80", border: "#22c55e" },
  task_update:  { bg: "#3a3a1a", text: "#facc15", border: "#eab308" },
  task_reject:  { bg: "#3a1a1a", text: "#f87171", border: "#ef4444" },
  task_cancel:  { bg: "#3a1a1a", text: "#f87171", border: "#ef4444" },
  clarify_req:  { bg: "#3a2a1a", text: "#fb923c", border: "#f97316" },
  clarify_resp: { bg: "#3a2a1a", text: "#fb923c", border: "#f97316" },
  broadcast:    { bg: "#2a1a3a", text: "#a78bfa", border: "#8b5cf6" },
  agent_join:   { bg: "#2a1a3a", text: "#a78bfa", border: "#8b5cf6" },
  agent_leave:  { bg: "#3a1a1a", text: "#f87171", border: "#ef4444" },
  ping:         { bg: "#1a1a2a", text: "#6366f1", border: "#4f46e5" },
  pong:         { bg: "#1a1a2a", text: "#6366f1", border: "#4f46e5" },
};

const DEFAULT_EVENT_THEME = { bg: "#1a1a24", text: "#8888aa", border: "#4a4a6a" };

function getAgentColor(name: string, agents: Agent[]): string {
  const idx = agents.findIndex((a) => a.agent_name === name);
  return AGENT_COLORS[Math.max(0, idx) % AGENT_COLORS.length];
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max) + "…";
}

interface Props {
  data: TeamData;
}

export function TeamDiagram({ data }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);

  // Auto-scroll to top when new messages arrive
  useEffect(() => {
    if (data.messages.length > prevCountRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    prevCountRef.current = data.messages.length;
  }, [data.messages.length]);

  const { agents, messages } = data;
  const reversed = [...messages].reverse(); // newest first

  return (
    <div className="team-view">
      {/* Agent Roster */}
      <div className="agent-roster">
        {agents.map((agent, i) => {
          const color = AGENT_COLORS[i % AGENT_COLORS.length];
          return (
            <div key={agent.session_id} className="agent-card" style={{ borderColor: color }}>
              <div className="agent-card-avatar" style={{ background: color }}>
                {agent.agent_name[0].toUpperCase()}
              </div>
              <div className="agent-card-info">
                <div className="agent-card-name" style={{ color }}>{agent.agent_name}</div>
                <div className="agent-card-session">{agent.session_id.slice(0, 12)}…</div>
                <div className="agent-card-meta">
                  <span className="agent-card-status-dot" style={{ background: STATUS_COLORS[agent.status] }} />
                  <span style={{ color: STATUS_COLORS[agent.status] }}>{agent.status}</span>
                  {agent.model && (
                    <span className="agent-card-model">{agent.provider}/{agent.model}</span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Message Timeline */}
      <div className="message-timeline" ref={scrollRef}>
        {reversed.map((msg) => {
          let payload: ParsedPayload = { event: "unknown" };
          try { payload = JSON.parse(msg.payload); } catch {}

          const event = payload.event;
          const theme = EVENT_THEME[event] || DEFAULT_EVENT_THEME;
          const fromColor = getAgentColor(msg.from_agent, agents);
          const isBroadcast = msg.to_agent === "all" || !msg.to_agent;
          const content = payload.content ? truncate(payload.content, 80) : "";
          const time = new Date(msg.created_at).toLocaleTimeString();

          if (isBroadcast) {
            // Broadcast: single agent announces to all
            return (
              <div key={msg.message_id} className="msg-row broadcast-row">
                <div className="msg-row-id">#{msg.message_id}</div>
                <div className="msg-row-time">{time}</div>
                <div className="msg-flow">
                  <div className="flow-agent" style={{ borderColor: fromColor, color: fromColor }}>
                    {msg.from_agent}
                  </div>
                  <div className="flow-arrow broadcast-arrow">
                    <div className="arrow-line" style={{ borderColor: theme.border }} />
                    <div className="arrow-label" style={{ background: theme.bg, color: theme.text, borderColor: theme.border }}>
                      {event}{payload.intent ? ` / ${payload.intent}` : ""}
                    </div>
                    <div className="arrow-head" style={{ borderLeftColor: theme.border }} />
                  </div>
                  <div className="flow-agent broadcast-target" style={{ borderColor: theme.border, color: theme.text }}>
                    all
                  </div>
                </div>
                {content && <div className="msg-row-content" style={{ color: theme.text }}>{content}</div>}
              </div>
            );
          }

          const toColor = getAgentColor(msg.to_agent, agents);

          return (
            <div key={msg.message_id} className="msg-row">
              <div className="msg-row-id">#{msg.message_id}</div>
              <div className="msg-row-time">{time}</div>
              <div className="msg-flow">
                <div className="flow-agent" style={{ borderColor: fromColor, color: fromColor }}>
                  {msg.from_agent}
                </div>
                <div className="flow-arrow">
                  <div className="arrow-line" style={{ borderColor: theme.border }} />
                  <div className="arrow-label" style={{ background: theme.bg, color: theme.text, borderColor: theme.border }}>
                    {event}
                  </div>
                  <div className="arrow-head" style={{ borderLeftColor: theme.border }} />
                </div>
                <div className="flow-agent" style={{ borderColor: toColor, color: toColor }}>
                  {msg.to_agent}
                </div>
              </div>
              {content && <div className="msg-row-content">{content}</div>}
              {msg.task_id && (
                <div className="msg-row-task">task:{String(msg.task_id).slice(0, 8)}</div>
              )}
            </div>
          );
        })}
        {reversed.length === 0 && (
          <div className="empty-state">No messages yet</div>
        )}
      </div>
    </div>
  );
}
