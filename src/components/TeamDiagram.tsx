import React, { useEffect, useRef, useMemo } from "react";
import mermaid from "mermaid";
import type { TeamData, Message, ParsedPayload } from "../types";

mermaid.initialize({
  startOnLoad: false,
  theme: "dark",
  themeVariables: {
    darkMode: true,
    background: "#0f0f13",
    primaryColor: "#1a1a24",
    primaryTextColor: "#e4e4ef",
    primaryBorderColor: "#7c6af6",
    lineColor: "#4a4a6a",
    secondaryColor: "#24243a",
    tertiaryColor: "#1a1a24",
    fontFamily: "Inter, -apple-system, sans-serif",
    fontSize: "14px",
    nodeBorder: "#7c6af6",
    nodeTextColor: "#e4e4ef",
    edgeLabelBackground: "#1a1a24",
  },
  flowchart: {
    htmlLabels: true,
    curve: "basis",
    padding: 20,
    nodeSpacing: 80,
    rankSpacing: 120,
    useMaxWidth: false,
  },
});

const STATUS_EMOJI: Record<string, string> = {
  available: "🟢",
  busy: "🟡",
  inactive: "🔴",
};

const EVENT_COLORS: Record<string, string> = {
  task_req: "#60a5fa",
  task_ack: "#4ade80",
  task_done: "#4ade80",
  task_update: "#facc15",
  task_reject: "#f87171",
  task_cancel: "#f87171",
  clarify_req: "#fb923c",
  clarify_resp: "#fb923c",
  broadcast: "#a78bfa",
  agent_join: "#a78bfa",
  agent_leave: "#f87171",
};

function sanitize(s: string): string {
  return s.replace(/[^a-zA-Z0-9_]/g, "_");
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + "…";
}

interface Props {
  data: TeamData;
  selectedMessages: Message[];
}

export function TeamDiagram({ data, selectedMessages }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);

  const diagram = useMemo(() => {
    const { agents } = data;
    if (agents.length === 0) return "";

    const lines: string[] = ["flowchart LR"];
    const agentNames = agents.map((a) => a.agent_name);
    const agentNameSet = new Set(agentNames);

    // Create subgraphs to force a grid layout when there are many agents
    // For 2 agents: side by side (LR handles it)
    // For 3-4: two rows of 2
    // For 5+: rows of 3
    const perRow = agents.length <= 2 ? agents.length : agents.length <= 4 ? 2 : 3;
    const rows: typeof agents[] = [];
    for (let i = 0; i < agents.length; i += perRow) {
      rows.push(agents.slice(i, i + perRow));
    }

    // Use invisible subgraphs to force row layout
    rows.forEach((row, ri) => {
      lines.push(`  subgraph row${ri}[" "]`);
      lines.push(`    direction LR`);
      for (const agent of row) {
        const id = sanitize(agent.agent_name);
        const emoji = STATUS_EMOJI[agent.status] || "⚪";
        const model = agent.model ? `<br/><span style='font-size:10px;color:#8888aa'>${agent.provider}/${agent.model}</span>` : "";
        const desc = agent.description ? `<br/><span style='font-size:11px;color:#aaaacc'>${truncate(agent.description, 40)}</span>` : "";
        lines.push(`    ${id}["${emoji} <b>${agent.agent_name}</b>${desc}${model}"]`);
      }
      lines.push(`  end`);
    });

    // Invisible links between rows to stack them vertically
    for (let ri = 0; ri < rows.length - 1; ri++) {
      const topFirst = sanitize(rows[ri][0].agent_name);
      const bottomFirst = sanitize(rows[ri + 1][0].agent_name);
      lines.push(`  ${topFirst} ~~~ ${bottomFirst}`);
    }

    // Add edges for selected messages
    for (const msg of selectedMessages) {
      let payload: ParsedPayload = { event: "unknown" };
      try { payload = JSON.parse(msg.payload); } catch {}

      const from = sanitize(msg.from_agent);
      const content = payload.content ? truncate(payload.content, 35) : "";
      const label = `#${msg.message_id} ${payload.event}${content ? "\\n" + content : ""}`;
      // Escape special mermaid chars in label
      const safeLabel = label.replace(/"/g, "'").replace(/[[\]{}()]/g, " ");

      if (msg.to_agent === "all" || !msg.to_agent) {
        // Broadcast: draw dashed edges to all other agents
        for (const name of agentNames) {
          if (name !== msg.from_agent) {
            const to = sanitize(name);
            lines.push(`  ${from} -. "${safeLabel}" .-> ${to}`);
          }
        }
      } else if (agentNameSet.has(msg.to_agent)) {
        const to = sanitize(msg.to_agent);
        lines.push(`  ${from} -- "${safeLabel}" --> ${to}`);
      }
    }

    // Style nodes based on status
    for (const agent of agents) {
      const id = sanitize(agent.agent_name);
      if (agent.status === "available") {
        lines.push(`  style ${id} fill:#1a2a1a,stroke:#4ade80,stroke-width:2px,color:#e4e4ef`);
      } else if (agent.status === "busy") {
        lines.push(`  style ${id} fill:#2a2a1a,stroke:#facc15,stroke-width:2px,color:#e4e4ef`);
      } else {
        lines.push(`  style ${id} fill:#2a1a1a,stroke:#f87171,stroke-width:2px,color:#e4e4ef`);
      }
    }

    // Make subgraph backgrounds transparent
    for (let ri = 0; ri < rows.length; ri++) {
      lines.push(`  style row${ri} fill:transparent,stroke:none`);
    }

    return lines.join("\n");
  }, [data, selectedMessages]);

  useEffect(() => {
    if (!containerRef.current || !diagram) return;

    const id = `mermaid-${++idRef.current}`;

    // Clean up old rendered elements from previous renders
    const oldEl = document.getElementById(id);
    if (oldEl) oldEl.remove();

    mermaid.render(id, diagram).then(({ svg }) => {
      if (containerRef.current) {
        containerRef.current.innerHTML = svg;
        // Make SVG responsive
        const svgEl = containerRef.current.querySelector("svg");
        if (svgEl) {
          svgEl.style.maxWidth = "100%";
          svgEl.style.maxHeight = "100%";
          svgEl.style.height = "auto";
          svgEl.removeAttribute("width");
        }
      }
    }).catch((err) => {
      console.error("Mermaid render error:", err, "\nDiagram:\n", diagram);
    });
  }, [diagram]);

  return (
    <div
      ref={containerRef}
      className="team-diagram"
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "auto",
        padding: 32,
      }}
    />
  );
}
