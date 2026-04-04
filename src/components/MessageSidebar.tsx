import React, { useEffect, useRef } from "react";
import type { Message, ParsedPayload } from "../types";

interface Props {
  messages: Message[];
  selectedIds: Set<number>;
  onToggle: (id: number) => void;
  latestAutoId: number | null;
}

export function MessageSidebar({ messages, selectedIds, onToggle, latestAutoId }: Props) {
  const sorted = [...messages].reverse().slice(0, 50);
  const topRef = useRef<HTMLDivElement>(null);

  // Scroll to top when new message arrives
  useEffect(() => {
    if (latestAutoId && topRef.current) {
      topRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [latestAutoId]);

  return (
    <>
      <h3>Messages <span style={{ fontSize: 10, fontWeight: 400, color: "var(--text-muted)" }}>click to show edge</span></h3>
      <div ref={topRef} />
      {sorted.map((m) => {
        let payload: ParsedPayload = { event: "unknown" };
        try { payload = JSON.parse(m.payload); } catch {}

        const arrow = m.to_agent === "all" ? "→ all" : `→ ${m.to_agent}`;
        const isSelected = selectedIds.has(m.message_id);
        const isLatest = m.message_id === latestAutoId;

        return (
          <div
            key={m.message_id}
            className={`message-item ${isSelected ? "selected" : ""} ${isLatest ? "latest" : ""}`}
            onClick={() => onToggle(m.message_id)}
          >
            <div className="msg-header">
              <span className="msg-from">{m.from_agent} {arrow}</span>
              <span className={`msg-event ${payload.event}`}>{payload.event}</span>
            </div>
            {payload.content && (
              <div className="msg-content">{payload.content}</div>
            )}
            <div className="msg-time">
              #{m.message_id} • {new Date(m.created_at).toLocaleTimeString()}
              {m.task_id ? ` • task:${String(m.task_id).slice(0, 8)}` : ""}
            </div>
          </div>
        );
      })}
      {sorted.length === 0 && (
        <div style={{ color: "var(--text-muted)", fontSize: 13, textAlign: "center", padding: 20 }}>
          No messages yet
        </div>
      )}
    </>
  );
}
