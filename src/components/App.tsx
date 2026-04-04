import React, { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useNavigate } from "react-router";
import { TeamDiagram } from "./TeamDiagram";
import { MessageSidebar } from "./MessageSidebar";
import { useTeamSocket } from "../hooks/useTeamSocket";
import type { Message } from "../types";

export function App() {
  const { teamName } = useParams();
  const navigate = useNavigate();
  const [teams, setTeams] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [latestAutoId, setLatestAutoId] = useState<number | null>(null);
  const prevMaxId = useRef<number>(0);

  const currentTeam = teamName || teams[0];
  const { teamData, connected } = useTeamSocket(currentTeam);

  useEffect(() => {
    fetch("/api/teams")
      .then((r) => r.json())
      .then((t: string[]) => {
        setTeams(t);
        if (!teamName && t.length > 0) {
          navigate(`/team/${t[0]}`, { replace: true });
        }
      });
  }, []);

  // Auto-select the newest message when new messages arrive
  useEffect(() => {
    if (!teamData?.messages.length) return;
    const maxId = Math.max(...teamData.messages.map((m) => m.message_id));
    if (prevMaxId.current > 0 && maxId > prevMaxId.current) {
      // New message arrived — auto-select it
      setSelectedIds((prev) => new Set([...prev, maxId]));
      setLatestAutoId(maxId);
    } else if (prevMaxId.current === 0) {
      // First load — select the latest message
      setSelectedIds(new Set([maxId]));
      setLatestAutoId(maxId);
    }
    prevMaxId.current = maxId;
  }, [teamData?.messages]);

  const handleToggle = useCallback((id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const selectedMessages: Message[] = teamData?.messages.filter((m) => selectedIds.has(m.message_id)) || [];

  return (
    <div className="app-layout">
      <header className="header-bar">
        <h1>🤖 Pi Teammate</h1>
        {teams.length > 0 && (
          <select
            className="team-selector"
            value={currentTeam || ""}
            onChange={(e) => navigate(`/team/${e.target.value}`)}
          >
            {teams.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        )}
        <div className={`ws-status ${connected ? "connected" : "disconnected"}`}>
          {connected ? "● Live" : "○ Reconnecting..."}
        </div>
        {teamData && (
          <div className="stats-bar">
            <div className="stat">
              Agents: <span className="stat-value">{teamData.agents.length}</span>
            </div>
            <div className="stat">
              Messages: <span className="stat-value">{teamData.messages.length}</span>
            </div>
            {selectedIds.size > 0 && (
              <div className="stat">
                Showing: <span className="stat-value">{selectedIds.size} edge{selectedIds.size > 1 ? "s" : ""}</span>
                <button
                  className="clear-btn"
                  onClick={() => setSelectedIds(new Set())}
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        )}
      </header>
      <div className="app-body">
        <div className="flow-container">
          {teamData ? (
            <TeamDiagram data={teamData} selectedMessages={selectedMessages} />
          ) : (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", color: "var(--text-muted)" }}>
              {connected ? "Loading team data..." : "Connecting..."}
            </div>
          )}
        </div>
        <div className="sidebar">
          <MessageSidebar
            messages={teamData?.messages || []}
            selectedIds={selectedIds}
            onToggle={handleToggle}
            latestAutoId={latestAutoId}
          />
        </div>
      </div>
    </div>
  );
}
