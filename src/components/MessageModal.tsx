import React, { useEffect, useState, useRef } from "react";
import type { Message, ParsedPayload, Agent } from "../types";

const EVENT_THEME: Record<string, { bg: string; text: string; border: string }> = {
  task_req:     { bg: "#1e3a5f", text: "#60a5fa", border: "#3b82f6" },
  task_ack:     { bg: "#1a3a2a", text: "#4ade80", border: "#22c55e" },
  task_done:    { bg: "#1a3a2a", text: "#4ade80", border: "#22c55e" },
  task_update:  { bg: "#3a3a1a", text: "#facc15", border: "#eab308" },
  task_reject:  { bg: "#3a1a1a", text: "#f87171", border: "#ef4444" },
  task_cancel:  { bg: "#3a1a1a", text: "#f87171", border: "#ef4444" },
  task_fail:    { bg: "#3a1a1a", text: "#f87171", border: "#ef4444" },
  clarify_req:  { bg: "#3a2a1a", text: "#fb923c", border: "#f97316" },
  clarify_resp: { bg: "#3a2a1a", text: "#fb923c", border: "#f97316" },
  broadcast:    { bg: "#2a1a3a", text: "#a78bfa", border: "#8b5cf6" },
  agent_join:   { bg: "#2a1a3a", text: "#a78bfa", border: "#8b5cf6" },
  agent_leave:  { bg: "#3a1a1a", text: "#f87171", border: "#ef4444" },
};

const DEFAULT_THEME = { bg: "#1a1a24", text: "#8888aa", border: "#4a4a6a" };

interface Props {
  message: Message;
  agents: Agent[];
  onClose: () => void;
}

interface FileData {
  path: string;
  size: number;
  truncated: boolean;
  content: string;
  error?: string;
}

export function MessageModal({ message, agents, onClose }: Props) {
  const [fileData, setFileData] = useState<FileData | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [showFile, setShowFile] = useState(false);
  const overlayRef = useRef<HTMLDivElement>(null);

  let payload: ParsedPayload = { event: "unknown" };
  try { payload = JSON.parse(message.payload); } catch {}

  const theme = EVENT_THEME[payload.event] || DEFAULT_THEME;
  const hasDetail = !!payload.detail;

  // Load file content when user clicks to view
  useEffect(() => {
    if (!showFile || !payload.detail) return;
    setFileLoading(true);
    fetch(`/api/file-content?path=${encodeURIComponent(payload.detail)}`)
      .then((r) => r.json())
      .then((data: FileData) => {
        setFileData(data);
        setFileLoading(false);
      })
      .catch(() => {
        setFileData({ path: payload.detail!, size: 0, truncated: false, content: "", error: "Failed to load file" });
        setFileLoading(false);
      });
  }, [showFile, payload.detail]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  // Close on backdrop click
  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === overlayRef.current) onClose();
  };

  const time = new Date(message.created_at).toLocaleString();
  const isBroadcast = message.to_agent === "all" || !message.to_agent;

  // Detect file extension for syntax hint
  const fileExt = payload.detail?.split(".").pop()?.toLowerCase() || "";
  const isMarkdown = fileExt === "md";

  return (
    <div className="modal-overlay" ref={overlayRef} onClick={handleOverlayClick}>
      <div className="modal-container">
        {/* Header */}
        <div className="modal-header" style={{ borderBottomColor: theme.border }}>
          <div className="modal-title">
            <span className="modal-event-badge" style={{ background: theme.bg, color: theme.text, borderColor: theme.border }}>
              {payload.event}
            </span>
            <span className="modal-msg-id">Message #{message.message_id}</span>
          </div>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        {/* Message Info */}
        <div className="modal-body">
          {/* Flow */}
          <div className="modal-flow">
            <span className="modal-agent">{message.from_agent}</span>
            <span className="modal-arrow" style={{ color: theme.text }}>→</span>
            <span className="modal-agent">{isBroadcast ? "all (broadcast)" : message.to_agent}</span>
          </div>

          {/* Metadata Grid */}
          <div className="modal-grid">
            <div className="modal-field">
              <label>Time</label>
              <span>{time}</span>
            </div>
            <div className="modal-field">
              <label>Channel</label>
              <span>{message.channel || "—"}</span>
            </div>
            {message.task_id && (
              <div className="modal-field">
                <label>Task ID</label>
                <span className="modal-mono">{String(message.task_id)}</span>
              </div>
            )}
            {message.ref_message_id && (
              <div className="modal-field">
                <label>Reply to</label>
                <span>#{message.ref_message_id}</span>
              </div>
            )}
            {payload.intent && (
              <div className="modal-field">
                <label>Intent</label>
                <span>{payload.intent}</span>
              </div>
            )}
            {payload.need_reply !== undefined && (
              <div className="modal-field">
                <label>Needs Reply</label>
                <span>{payload.need_reply ? "Yes" : "No"}</span>
              </div>
            )}
          </div>

          {/* Content */}
          {payload.content && (
            <div className="modal-section">
              <label>Content</label>
              <div className="modal-content-box">{payload.content}</div>
            </div>
          )}

          {/* Detail file */}
          {hasDetail && (
            <div className="modal-section">
              <label>Detail File</label>
              <div className="modal-file-path">
                <span className="modal-mono">{payload.detail}</span>
                {!showFile && (
                  <button className="modal-view-file-btn" style={{ color: theme.text, borderColor: theme.border }} onClick={() => setShowFile(true)}>
                    📄 View File
                  </button>
                )}
              </div>
              {showFile && (
                <div className="modal-file-viewer">
                  {fileLoading ? (
                    <div className="modal-file-loading">Loading file…</div>
                  ) : fileData?.error ? (
                    <div className="modal-file-error">⚠ {fileData.error}</div>
                  ) : fileData ? (
                    <>
                      <div className="modal-file-meta">
                        <span>{formatFileSize(fileData.size)}</span>
                        {fileData.truncated && <span className="modal-file-truncated">Truncated to 500KB</span>}
                        <button className="modal-collapse-btn" onClick={() => setShowFile(false)}>▲ Collapse</button>
                      </div>
                      <pre className="modal-file-content"><code>{fileData.content}</code></pre>
                    </>
                  ) : null}
                </div>
              )}
            </div>
          )}

          {/* Raw Payload (collapsible) */}
          <RawPayload payload={message.payload} />
        </div>
      </div>
    </div>
  );
}

function RawPayload({ payload }: { payload: string }) {
  const [expanded, setExpanded] = useState(false);
  let formatted = payload;
  try { formatted = JSON.stringify(JSON.parse(payload), null, 2); } catch {}

  return (
    <div className="modal-section">
      <label>
        <button className="modal-toggle" onClick={() => setExpanded(!expanded)}>
          {expanded ? "▼" : "▶"} Raw Payload
        </button>
      </label>
      {expanded && (
        <pre className="modal-raw-payload"><code>{formatted}</code></pre>
      )}
    </div>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
