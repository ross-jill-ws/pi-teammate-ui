import { useEffect, useRef, useState, useCallback } from "react";
import type { TeamData } from "../types";

export function useTeamSocket(team: string | undefined) {
  const [teamData, setTeamData] = useState<TeamData | null>(null);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const connect = useCallback(() => {
    if (!team) return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${location.host}/ws?team=${encodeURIComponent(team)}`);

    ws.onopen = () => {
      setConnected(true);
      wsRef.current = ws;
    };

    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === "team-data") {
          setTeamData(msg.data);
        }
      } catch {}
    };

    ws.onclose = () => {
      setConnected(false);
      wsRef.current = null;
      // Auto-reconnect after 2s
      reconnectTimer.current = setTimeout(connect, 2000);
    };

    ws.onerror = () => ws.close();

    return ws;
  }, [team]);

  useEffect(() => {
    const ws = connect();
    return () => {
      clearTimeout(reconnectTimer.current);
      ws?.close();
    };
  }, [connect]);

  // Switch team on existing connection
  useEffect(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN && team) {
      wsRef.current.send(JSON.stringify({ type: "subscribe", team }));
    }
  }, [team]);

  return { teamData, connected };
}
