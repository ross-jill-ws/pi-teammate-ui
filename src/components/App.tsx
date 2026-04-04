import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router";
import { TeamDiagram } from "./TeamDiagram";
import { useTeamSocket } from "../hooks/useTeamSocket";
import { useTheme } from "../hooks/useTheme";

export function App() {
  const { teamName } = useParams();
  const navigate = useNavigate();
  const [teams, setTeams] = useState<string[]>([]);

  const currentTeam = teamName || teams[0];
  const { teamData, connected } = useTeamSocket(currentTeam);
  const { theme, toggle: toggleTheme } = useTheme();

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
        <button className="theme-toggle" onClick={toggleTheme} title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
          {theme === "dark" ? "☀️" : "🌙"}
        </button>
        {teamData && (
          <div className="stats-bar">
            <div className="stat">
              Agents: <span className="stat-value">{teamData.agents.length}</span>
            </div>
            <div className="stat">
              Messages: <span className="stat-value">{teamData.messages.length}</span>
            </div>
          </div>
        )}
      </header>
      <div className="app-content">
        {teamData ? (
          <TeamDiagram data={teamData} />
        ) : (
          <div className="empty-state">
            {connected ? "Loading team data..." : "Connecting..."}
          </div>
        )}
      </div>
    </div>
  );
}
