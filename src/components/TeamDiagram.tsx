import React, { useEffect, useRef, useMemo } from "react";
import * as d3 from "d3";
import type { TeamData, Message, ParsedPayload, Agent } from "../types";

const STATUS_COLORS: Record<string, string> = {
  available: "#4ade80",
  busy: "#facc15",
  inactive: "#f87171",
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

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + "…";
}

interface NodePos {
  x: number;
  y: number;
  agent: Agent;
}

interface EdgeInfo {
  from: string;
  to: string;
  label: string;
  event: string;
  color: string;
  messageId: number;
  isBroadcast: boolean;
}

interface Props {
  data: TeamData;
  selectedMessages: Message[];
}

export function TeamDiagram({ data, selectedMessages }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Store node positions so they persist across renders
  const nodePositionsRef = useRef<Map<string, { x: number; y: number }>>(new Map());

  // Compute stable node positions — only recalculate when agent list changes
  const nodePositions = useMemo(() => {
    const { agents } = data;
    if (agents.length === 0) return [];

    const existing = nodePositionsRef.current;
    const positions: NodePos[] = [];

    // Layout: circle arrangement, centered
    const cx = 0, cy = 0;
    const radius = Math.max(150, agents.length * 55);
    const angleStep = (2 * Math.PI) / agents.length;

    agents.forEach((agent, i) => {
      // Reuse existing position if agent already placed
      const prev = existing.get(agent.agent_name);
      if (prev) {
        positions.push({ x: prev.x, y: prev.y, agent });
      } else {
        const angle = angleStep * i - Math.PI / 2;
        const x = cx + radius * Math.cos(angle);
        const y = cy + radius * Math.sin(angle);
        positions.push({ x, y, agent });
      }
    });

    // Save to ref
    const newMap = new Map<string, { x: number; y: number }>();
    for (const p of positions) {
      newMap.set(p.agent.agent_name, { x: p.x, y: p.y });
    }
    nodePositionsRef.current = newMap;

    return positions;
  }, [data.agents.map((a) => a.agent_name + a.status).join(",")]);

  // Compute edges from selected messages
  const edges = useMemo(() => {
    const agentNames = new Set(data.agents.map((a) => a.agent_name));
    const result: EdgeInfo[] = [];

    for (const msg of selectedMessages) {
      let payload: ParsedPayload = { event: "unknown" };
      try { payload = JSON.parse(msg.payload); } catch {}

      const event = payload.event;
      const color = EVENT_COLORS[event] || "#7c6af6";
      const content = payload.content ? truncate(payload.content, 40) : "";
      const label = `#${msg.message_id} ${event}${content ? "\n" + content : ""}`;

      if (msg.to_agent === "all" || !msg.to_agent) {
        for (const name of agentNames) {
          if (name !== msg.from_agent) {
            result.push({
              from: msg.from_agent,
              to: name,
              label,
              event,
              color,
              messageId: msg.message_id,
              isBroadcast: true,
            });
          }
        }
      } else if (agentNames.has(msg.to_agent)) {
        result.push({
          from: msg.from_agent,
          to: msg.to_agent,
          label,
          event,
          color,
          messageId: msg.message_id,
          isBroadcast: false,
        });
      }
    }
    return result;
  }, [selectedMessages, data.agents]);

  // D3 rendering
  useEffect(() => {
    const svg = d3.select(svgRef.current);
    if (!svgRef.current || !containerRef.current) return;

    const { width, height } = containerRef.current.getBoundingClientRect();
    svg.attr("viewBox", `${-width / 2} ${-height / 2} ${width} ${height}`);

    // --- DEFS (arrowheads) ---
    let defs = svg.select<SVGDefsElement>("defs");
    if (defs.empty()) defs = svg.append("defs");

    // Create/update arrow markers for each color
    const usedColors = new Set(edges.map((e) => e.color));
    usedColors.forEach((color) => {
      const markerId = `arrow-${color.replace("#", "")}`;
      let marker = defs.select<SVGMarkerElement>(`#${markerId}`);
      if (marker.empty()) {
        marker = defs.append("marker")
          .attr("id", markerId)
          .attr("viewBox", "0 0 10 6")
          .attr("refX", 10)
          .attr("refY", 3)
          .attr("markerWidth", 10)
          .attr("markerHeight", 6)
          .attr("orient", "auto");
        marker.append("path")
          .attr("d", "M0,0 L10,3 L0,6 Z");
      }
      marker.select("path").attr("fill", color);
    });

    // --- EDGES layer ---
    let edgesGroup = svg.select<SVGGElement>(".edges-layer");
    if (edgesGroup.empty()) edgesGroup = svg.append("g").attr("class", "edges-layer");

    const posMap = new Map(nodePositions.map((n) => [n.agent.agent_name, n]));
    const NODE_W = 160, NODE_H = 80;

    // Compute edge paths with offset for parallel edges
    const edgeCountBetween = new Map<string, number>();
    const edgeIndexMap = new Map<number, number>(); // messageId -> index in pair

    // Count edges between each pair (in both directions treated as same pair)
    for (const e of edges) {
      const pairKey = [e.from, e.to].sort().join("||");
      const count = edgeCountBetween.get(pairKey) || 0;
      edgeIndexMap.set(e.messageId, count);
      edgeCountBetween.set(pairKey, count + 1);
    }

    // Build edge data with curved paths
    const edgePaths = edges.map((e) => {
      const fromNode = posMap.get(e.from);
      const toNode = posMap.get(e.to);
      if (!fromNode || !toNode) return null;

      const pairKey = [e.from, e.to].sort().join("||");
      const totalInPair = edgeCountBetween.get(pairKey) || 1;
      const idx = edgeIndexMap.get(e.messageId) || 0;

      // Calculate edge start/end at node borders
      const dx = toNode.x - fromNode.x;
      const dy = toNode.y - fromNode.y;
      const angle = Math.atan2(dy, dx);

      // Start from edge of source node box
      const sx = fromNode.x + Math.cos(angle) * (NODE_W / 2 + 4);
      const sy = fromNode.y + Math.sin(angle) * (NODE_H / 2 + 4);

      // End at edge of target node box
      const ex = toNode.x - Math.cos(angle) * (NODE_W / 2 + 12);
      const ey = toNode.y - Math.sin(angle) * (NODE_H / 2 + 12);

      // Curve offset for parallel edges
      const offsetBase = totalInPair > 1 ? (idx - (totalInPair - 1) / 2) * 30 : 0;
      const perpX = -Math.sin(angle) * offsetBase;
      const perpY = Math.cos(angle) * offsetBase;

      const mx = (sx + ex) / 2 + perpX;
      const my = (sy + ey) / 2 + perpY;

      const path = `M${sx},${sy} Q${mx},${my} ${ex},${ey}`;

      return { ...e, path, mx, my };
    }).filter(Boolean) as (EdgeInfo & { path: string; mx: number; my: number })[];

    // D3 edge join
    const edgeSel = edgesGroup.selectAll<SVGGElement, typeof edgePaths[0]>(".edge-group")
      .data(edgePaths, (d) => `${d.messageId}-${d.from}-${d.to}`);

    // Exit
    edgeSel.exit()
      .transition().duration(200).style("opacity", 0).remove();

    // Enter
    const edgeEnter = edgeSel.enter().append("g")
      .attr("class", "edge-group")
      .style("opacity", 0);

    edgeEnter.append("path")
      .attr("class", "edge-path")
      .attr("fill", "none")
      .attr("stroke-width", 2);

    edgeEnter.append("rect")
      .attr("class", "edge-label-bg")
      .attr("rx", 4)
      .attr("fill", "#1a1a24")
      .attr("stroke", "#2a2a3e")
      .attr("stroke-width", 0.5);

    edgeEnter.append("text")
      .attr("class", "edge-label")
      .attr("text-anchor", "middle")
      .attr("font-size", 10)
      .attr("font-family", "Inter, sans-serif");

    edgeEnter.transition().duration(300).style("opacity", 1);

    // Update (enter + update)
    const edgeMerge = edgeEnter.merge(edgeSel);

    edgeMerge.select(".edge-path")
      .attr("d", (d) => d.path)
      .attr("stroke", (d) => d.color)
      .attr("stroke-dasharray", (d) => d.isBroadcast ? "6,3" : "none")
      .attr("marker-end", (d) => `url(#arrow-${d.color.replace("#", "")})`);

    // Multi-line labels
    edgeMerge.each(function (d) {
      const g = d3.select(this);
      const textEl = g.select<SVGTextElement>(".edge-label");
      const lines = d.label.split("\n");

      textEl.selectAll("tspan").remove();
      lines.forEach((line, i) => {
        textEl.append("tspan")
          .attr("x", 0)
          .attr("dy", i === 0 ? 0 : 14)
          .attr("fill", i === 0 ? d.color : "#8888aa")
          .text(line);
      });

      textEl.attr("transform", `translate(${d.mx},${d.my - (lines.length - 1) * 7})`);

      // Size background rect to text
      const bbox = (textEl.node() as SVGTextElement).getBBox();
      g.select(".edge-label-bg")
        .attr("x", bbox.x - 6)
        .attr("y", bbox.y - 3)
        .attr("width", bbox.width + 12)
        .attr("height", bbox.height + 6);
    });

    // --- NODES layer (always on top of edges) ---
    let nodesGroup = svg.select<SVGGElement>(".nodes-layer");
    if (nodesGroup.empty()) nodesGroup = svg.append("g").attr("class", "nodes-layer");

    const nodeSel = nodesGroup.selectAll<SVGGElement, NodePos>(".agent-node-g")
      .data(nodePositions, (d) => d.agent.agent_name);

    // Enter
    const nodeEnter = nodeSel.enter().append("g")
      .attr("class", "agent-node-g")
      .attr("transform", (d) => `translate(${d.x},${d.y})`);

    // Node background rect
    nodeEnter.append("rect")
      .attr("class", "node-bg")
      .attr("x", -NODE_W / 2)
      .attr("y", -NODE_H / 2)
      .attr("width", NODE_W)
      .attr("height", NODE_H)
      .attr("rx", 12)
      .attr("fill", "#1a1a24");

    // Status dot
    nodeEnter.append("circle")
      .attr("class", "status-dot")
      .attr("cx", -NODE_W / 2 + 24)
      .attr("cy", -8)
      .attr("r", 5);

    // Agent name
    nodeEnter.append("text")
      .attr("class", "agent-name-text")
      .attr("x", -NODE_W / 2 + 36)
      .attr("y", -4)
      .attr("font-size", 16)
      .attr("font-weight", 600)
      .attr("fill", "#e4e4ef")
      .attr("font-family", "Inter, sans-serif");

    // Model/provider text
    nodeEnter.append("text")
      .attr("class", "agent-model-text")
      .attr("x", -NODE_W / 2 + 24)
      .attr("y", 18)
      .attr("font-size", 10)
      .attr("fill", "#8888aa")
      .attr("font-family", "Inter, sans-serif");

    // Status label
    nodeEnter.append("text")
      .attr("class", "agent-status-text")
      .attr("x", NODE_W / 2 - 12)
      .attr("y", -4)
      .attr("text-anchor", "end")
      .attr("font-size", 10)
      .attr("font-family", "Inter, sans-serif");

    // Update
    const nodeMerge = nodeEnter.merge(nodeSel);

    nodeMerge.select(".node-bg")
      .attr("stroke", (d) => STATUS_COLORS[d.agent.status] || "#4a4a6a")
      .attr("stroke-width", 2);

    nodeMerge.select(".status-dot")
      .attr("fill", (d) => STATUS_COLORS[d.agent.status] || "#4a4a6a");

    nodeMerge.select(".agent-name-text")
      .text((d) => d.agent.agent_name);

    nodeMerge.select(".agent-model-text")
      .text((d) => d.agent.model ? `${d.agent.provider}/${d.agent.model}` : "");

    nodeMerge.select(".agent-status-text")
      .text((d) => d.agent.status)
      .attr("fill", (d) => STATUS_COLORS[d.agent.status] || "#8888aa");

    // Smooth transition for position (in case agents are added)
    nodeMerge.transition().duration(300)
      .attr("transform", (d) => `translate(${d.x},${d.y})`);

    // Exit
    nodeSel.exit().transition().duration(200).style("opacity", 0).remove();

  }, [nodePositions, edges]);

  // Handle resize
  useEffect(() => {
    const container = containerRef.current;
    const svgEl = svgRef.current;
    if (!container || !svgEl) return;

    const observer = new ResizeObserver(() => {
      const { width, height } = container.getBoundingClientRect();
      d3.select(svgEl).attr("viewBox", `${-width / 2} ${-height / 2} ${width} ${height}`);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      className="team-diagram"
      style={{ width: "100%", height: "100%", overflow: "hidden" }}
    >
      <svg
        ref={svgRef}
        style={{ width: "100%", height: "100%" }}
      />
    </div>
  );
}
