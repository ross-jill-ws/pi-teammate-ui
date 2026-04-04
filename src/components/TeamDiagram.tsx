import React, { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router";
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

// All known event types in logical grouping order
const ALL_EVENT_TYPES = [
  "task_req", "task_ack", "task_done", "task_update",
  "task_reject", "task_cancel", "task_fail",
  "clarify_req", "clarify_resp",
  "broadcast", "agent_join", "agent_leave",
  "info_only", "ping", "pong",
];

function getAgentColor(name: string, agents: Agent[]): string {
  const idx = agents.findIndex((a) => a.agent_name === name);
  return AGENT_COLORS[Math.max(0, idx) % AGENT_COLORS.length];
}

interface Props {
  data: TeamData;
}

export function TeamDiagram({ data }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);
  const [selectedMsg, setSelectedMsg] = useState<Message | null>(null);
  const [newMsgIds, setNewMsgIds] = useState<Set<number>>(new Set());
  const [searchParams, setSearchParams] = useSearchParams();

  // --- Restore filters from URL ---
  const agentFilterName = searchParams.get("agent") || null;
  const agentFilterSender = searchParams.get("sender") !== "0";
  const agentFilterReceiver = searchParams.get("receiver") !== "0";
  const eventFilterParam = searchParams.get("events");
  // null (param absent) = show all; "" (param present but empty) = show none
  const eventFilter: Set<string> | null = eventFilterParam === null
    ? null
    : new Set(eventFilterParam.split(",").filter(Boolean));

  // --- URL updater (merges params) ---
  const updateParams = useCallback((updates: Record<string, string | null>) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(updates)) {
        if (v === null) next.delete(k);
        else next.set(k, v);
      }
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  // --- Agent filter actions ---
  const handleAgentClick = (name: string) => {
    if (agentFilterName === name) {
      updateParams({ agent: null, sender: null, receiver: null });
    } else {
      updateParams({ agent: name, sender: null, receiver: null });
    }
  };

  const toggleSender = () => {
    const next = agentFilterSender ? "0" : null; // null = default (on)
    updateParams({ sender: next });
  };

  const toggleReceiver = () => {
    const next = agentFilterReceiver ? "0" : null;
    updateParams({ receiver: next });
  };

  // --- Event type filter actions ---
  const toggleEventType = (eventType: string) => {
    let next: Set<string>;
    if (!eventFilter) {
      // Currently showing all → switch to all-except-this
      next = new Set(discoveredEventTypes.filter((e) => e !== eventType));
    } else if (eventFilter.has(eventType)) {
      next = new Set(eventFilter);
      next.delete(eventType);
    } else {
      next = new Set(eventFilter);
      next.add(eventType);
    }
    // If all selected or none, clear the param
    if (next.size === 0) {
      updateParams({ events: "" }); // empty = show none
    } else if (next.size >= discoveredEventTypes.length) {
      updateParams({ events: null }); // null = show all (default)
    } else {
      updateParams({ events: Array.from(next).join(",") });
    }
  };

  const selectAllEvents = () => updateParams({ events: null });

  const selectNoneEvents = () => updateParams({ events: "" });

  // --- Discover event types present in data ---
  const discoveredEventTypes = useMemo(() => {
    const found = new Set<string>();
    for (const msg of data.messages) {
      try {
        const p: ParsedPayload = JSON.parse(msg.payload);
        found.add(p.event);
      } catch {}
    }
    // Maintain logical order, then append any unknown ones
    const ordered = ALL_EVENT_TYPES.filter((e) => found.has(e));
    for (const e of found) {
      if (!ordered.includes(e)) ordered.push(e);
    }
    return ordered;
  }, [data.messages]);

  // --- Auto-scroll on new messages + track new IDs for animation ---
  useEffect(() => {
    const prevCount = prevCountRef.current;
    if (data.messages.length > prevCount) {
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      // Mark new messages for fly-in animation
      const ids = new Set<number>();
      for (let i = prevCount; i < data.messages.length; i++) {
        ids.add(data.messages[i].message_id);
      }
      setNewMsgIds(ids);
      // Clear animation class after animation completes
      const timer = setTimeout(() => setNewMsgIds(new Set()), 600);
      prevCountRef.current = data.messages.length;
      return () => clearTimeout(timer);
    }
    prevCountRef.current = data.messages.length;
  }, [data.messages.length]);

  const { agents, messages } = data;

  // --- Filter messages ---
  const filteredMessages = useMemo(() => {
    const reversed = [...messages].reverse();

    return reversed.filter((msg) => {
      // Event type filter
      if (eventFilter !== null) {
        try {
          const p: ParsedPayload = JSON.parse(msg.payload);
          if (!eventFilter.has(p.event)) return false;
        } catch {
          return false;
        }
      }

      // Agent filter
      if (agentFilterName) {
        const isSender = msg.from_agent === agentFilterName;
        const isReceiver = msg.to_agent === agentFilterName || msg.to_agent === "all";
        if (agentFilterSender && agentFilterReceiver) return isSender || isReceiver;
        if (agentFilterSender) return isSender;
        if (agentFilterReceiver) return isReceiver;
        return false;
      }

      return true;
    });
  }, [messages, agentFilterName, agentFilterSender, agentFilterReceiver, eventFilter]);

  const hasAnyFilter = !!agentFilterName || eventFilter !== null;
  const clearAllFilters = () => updateParams({ agent: null, sender: null, receiver: null, events: null });

  return (
    <div className="team-view">
      {/* Agent Roster */}
      <div className="agent-roster">
        {agents.map((agent, i) => {
          const color = AGENT_COLORS[i % AGENT_COLORS.length];
          const isSelected = agentFilterName === agent.agent_name;
          const isDimmed = agentFilterName && !isSelected;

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
                  <label className={`filter-checkbox ${agentFilterSender ? "checked" : ""}`}>
                    <input type="checkbox" checked={agentFilterSender} onChange={toggleSender} />
                    <span className="filter-arrow">→</span> Sender
                  </label>
                  <label className={`filter-checkbox ${agentFilterReceiver ? "checked" : ""}`}>
                    <input type="checkbox" checked={agentFilterReceiver} onChange={toggleReceiver} />
                    <span className="filter-arrow">←</span> Receiver
                  </label>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Event Type Filter */}
      {discoveredEventTypes.length > 0 && (
        <div className="event-filter-bar">
          <span className="event-filter-label">Events:</span>
          <div className="event-filter-chips">
            {discoveredEventTypes.map((et) => {
              const evStyles = getEventStyles(et);
              const isActive = eventFilter === null || eventFilter.has(et);
              return (
                <button
                  key={et}
                  className={`event-chip ${isActive ? "active" : "inactive"}`}
                  style={isActive ? evStyles : undefined}
                  onClick={() => toggleEventType(et)}
                >
                  {et}
                </button>
              );
            })}
          </div>
          <div className="event-filter-actions">
            <button className="event-filter-btn" onClick={selectAllEvents}>All</button>
            <button className="event-filter-btn" onClick={selectNoneEvents}>None</button>
          </div>
        </div>
      )}

      {/* Active filter summary */}
      {hasAnyFilter && (
        <div className="filter-bar">
          <span>
            {agentFilterName && (
              <>Agent: <strong>{agentFilterName}</strong>
              {agentFilterSender && agentFilterReceiver ? "" : agentFilterSender ? " (sender)" : agentFilterReceiver ? " (receiver)" : " (none)"}
              {eventFilter !== null ? " · " : ""}</>
            )}
            {eventFilter !== null && (
              <>Events: <strong>{eventFilter.size === 0 ? "none" : `${eventFilter.size}/${discoveredEventTypes.length}`}</strong></>
            )}
            {" — "}{filteredMessages.length} message{filteredMessages.length !== 1 ? "s" : ""}
          </span>
          <button className="filter-clear" onClick={clearAllFilters}>✕ Clear all</button>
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
              className={`msg-row ${isBroadcast ? "broadcast-row" : ""} ${newMsgIds.has(msg.message_id) ? "msg-fly-in" : ""}`}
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
            {hasAnyFilter ? "No messages match these filters" : "No messages yet"}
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
