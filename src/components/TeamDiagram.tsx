import React, { useEffect, useRef, useState, useMemo } from "react";
import type { TeamData, Message, ParsedPayload, Agent } from "../types";
import { MessageModal } from "./MessageModal";
import { getEventStyles, getEventColor } from "../eventTheme";

const AGENT_COLORS = [
  "#7c6af6", "#f472b6", "#60a5fa", "#fb923c",
  "#4ade80", "#e879f9", "#2dd4bf", "#f87171",
  "#a78bfa", "#facc15",
];

const STATUS_COLORS: Record<string, string> = {
  available: "#22c55e",
  busy: "#eab308",
  inactive: "#ef4444",
};

function getAgentColor(name: string, agents: Agent[]): string {
  const idx = agents.findIndex((a) => a.agent_name === name);
  return AGENT_COLORS[Math.max(0, idx) % AGENT_COLORS.length];
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : s.slice(0, max) + "…";
}

interface AgentFilter {
  name: string;
  sender: boolean;
  receiver: boolean;
}

interface Props {
  data: TeamData;
}

export function TeamDiagram({ data }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);
  const [selectedMsg, setSelectedMsg] = useState<Message | null>(null);
  const [agentFilter, setAgentFilter] = useState<AgentFilter | null>(null);

  // Auto-scroll to top when new messages arrive
  useEffect(() => {
    if (data.messages.length > prevCountRef.current && scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
    prevCountRef.current = data.messages.length;
  }, [data.messages.length]);

  const { agents, messages } = data;

  // Filter messages based on selected agent
  const filteredMessages = useMemo(() => {
    const reversed = [...messages].reverse();
    if (!agentFilter) return reversed;

    return reversed.filter((msg) => {
      const isSender = msg.from_agent === agentFilter.name;
      const isReceiver = msg.to_agent === agentFilter.name || msg.to_agent === "all";

      if (agentFilter.sender && agentFilter.receiver) return isSender || isReceiver;
      if (agentFilter.sender) return isSender;
      if (agentFilter.receiver) return isReceiver;
      return false;
    });
  }, [messages, agentFilter]);

  const handleAgentClick = (name: string) => {
    if (agentFilter?.name === name) {
      setAgentFilter(null); // deselect
    } else {
      setAgentFilter({ name, sender: true, receiver: true });
    }
  };

  const toggleSender = () => {
    if (!agentFilter) return;
    setAgentFilter({ ...agentFilter, sender: !agentFilter.sender });
  };

  const toggleReceiver = () => {
    if (!agentFilter) return;
    setAgentFilter({ ...agentFilter, receiver: !agentFilter.receiver });
  };

  return (
    <div className="team-view">
      {/* Agent Roster */}
      <div className="agent-roster">
        {agents.map((agent, i) => {
          const color = AGENT_COLORS[i % AGENT_COLORS.length];
          const isSelected = agentFilter?.name === agent.agent_name;
          const isDimmed = agentFilter && !isSelected;

          return (
            <div
              key={agent.session_id}
              className={`agent-card ${isSelected ? "agent-card-selected" : ""} ${isDimmed ? "agent-card-dimmed" : ""}`}
              style={{ borderColor: color }}
              onClick={() => handleAgentClick(agent.agent_name)}
            >
              <div className="agent-card-avatar" style={{ background: color }}>
                {agent.agent_name[0].toUpperCase()}
              </div>
              <div className="agent-card-info">
                <div className="agent-card-name" style={{ color }}>{agent.agent_name}</div>
                <div className="agent-card-session">{agent.session_id}</div>
                <div className="agent-card-meta">
                  <span className="agent-card-status-dot" style={{ background: STATUS_COLORS[agent.status] }} />
                  <span style={{ color: STATUS_COLORS[agent.status] }}>{agent.status}</span>
                  {agent.model && (
                    <span className="agent-card-model">{agent.provider}/{agent.model}</span>
                  )}
                </div>
              </div>
              {isSelected && (
                <div className="agent-filter-controls" onClick={(e) => e.stopPropagation()}>
                  <label className={`filter-checkbox ${agentFilter?.sender ? "checked" : ""}`}>
                    <input type="checkbox" checked={agentFilter?.sender ?? true} onChange={toggleSender} />
                    <span className="filter-arrow">→</span> Sender
                  </label>
                  <label className={`filter-checkbox ${agentFilter?.receiver ? "checked" : ""}`}>
                    <input type="checkbox" checked={agentFilter?.receiver ?? true} onChange={toggleReceiver} />
                    <span className="filter-arrow">←</span> Receiver
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Filter indicator */}
      {agentFilter && (
        <div className="filter-bar">
          <span>
            Filtering: <strong>{agentFilter.name}</strong>
            {agentFilter.sender && agentFilter.receiver ? " (all)" : agentFilter.sender ? " (as sender)" : agentFilter.receiver ? " (as receiver)" : " (none)"}
            {" "} — {filteredMessages.length} message{filteredMessages.length !== 1 ? "s" : ""}
          </span>
          <button className="filter-clear" onClick={() => setAgentFilter(null)}>✕ Clear</button>
        </div>
      )}

      {/* Message Timeline */}
      <div className="message-timeline" ref={scrollRef}>
        {filteredMessages.map((msg) => {
          let payload: ParsedPayload = { event: "unknown" };
          try { payload = JSON.parse(msg.payload); } catch {}

          const event = payload.event;
          const evStyles = getEventStyles(event);
          const evColor = getEventColor(event);
          const fromColor = getAgentColor(msg.from_agent, agents);
          const isBroadcast = msg.to_agent === "all" || !msg.to_agent;
          const content = payload.content || "";
          const time = new Date(msg.created_at).toLocaleTimeString();
          const toColor = isBroadcast ? evColor : getAgentColor(msg.to_agent, agents);

          return (
            <div
              key={msg.message_id}
              className={`msg-row ${isBroadcast ? "broadcast-row" : ""}`}
              onClick={() => setSelectedMsg(msg)}
            >
              <div className="msg-row-left">
                <div className="msg-row-meta">
                  <span className="msg-row-id">#{msg.message_id}</span>
                  <span className="msg-row-time">{time}</span>
                </div>
                <div className="msg-flow">
                  <div className="flow-agent" style={{ borderColor: fromColor, color: fromColor }}>
                    {msg.from_agent}
                  </div>
                  <div className="flow-arrow">
                    <div className="arrow-line" style={{ borderColor: evColor }} />
                    <div className="arrow-label" style={evStyles}>
                      {event}{isBroadcast && payload.intent ? ` / ${payload.intent}` : ""}
                    </div>
                    <div className="arrow-head" style={{ borderLeftColor: evColor }} />
                  </div>
                  <div className={`flow-agent ${isBroadcast ? "broadcast-target" : ""}`} style={{ borderColor: toColor, color: toColor }}>
                    {isBroadcast ? "all" : msg.to_agent}
                  </div>
                </div>
              </div>
              <div className="msg-row-right">
                {content && <div className="msg-row-content" style={{ color: isBroadcast ? evColor : undefined }}>{content}</div>}
                {msg.task_id && (
                  <div className="msg-row-task">task:{String(msg.task_id).slice(0, 8)}</div>
                )}
              </div>
            </div>
          );
        })}
        {filteredMessages.length === 0 && (
          <div className="empty-state">
            {agentFilter ? "No messages match this filter" : "No messages yet"}
          </div>
        )}
      </div>

      {/* Message Detail Modal */}
      {selectedMsg && (
        <MessageModal
          message={selectedMsg}
          agents={agents}
          onClose={() => setSelectedMsg(null)}
        />
      )}
    </div>
  );
}
