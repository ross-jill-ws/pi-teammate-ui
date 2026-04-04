// Event color definitions — the 'color' is the accent, bg is derived with transparency
export interface EventStyle {
  color: string;  // accent color for text, border, line
}

const EVENTS: Record<string, EventStyle> = {
  task_req:     { color: "#3b82f6" },
  task_ack:     { color: "#22c55e" },
  task_done:    { color: "#22c55e" },
  task_update:  { color: "#eab308" },
  task_reject:  { color: "#ef4444" },
  task_cancel:  { color: "#ef4444" },
  task_fail:    { color: "#ef4444" },
  clarify_req:  { color: "#f97316" },
  clarify_resp: { color: "#f97316" },
  broadcast:    { color: "#8b5cf6" },
  agent_join:   { color: "#8b5cf6" },
  agent_leave:  { color: "#ef4444" },
  info_only:    { color: "#6366f1" },
  ping:         { color: "#6366f1" },
  pong:         { color: "#6366f1" },
};

const DEFAULT_COLOR = "#6b7280";

export function getEventColor(event: string): string {
  return EVENTS[event]?.color || DEFAULT_COLOR;
}

// Returns inline styles for event badges/labels — works in both light & dark
export function getEventStyles(event: string) {
  const color = getEventColor(event);
  return {
    color,
    borderColor: color,
    backgroundColor: color + "18", // 10% opacity — adapts naturally
  };
}
