import React, { useEffect, useRef, useCallback } from "react";
import * as d3 from "d3";
import type { TeamData, Message, ParsedPayload, Agent } from "../types";

const STATUS_COLORS: Record<string, string> = {
  available: "#4ade80",
  busy: "#facc15",
  inactive: "#f87171",
};

// Distinct hues for each agent node
const AGENT_PALETTE = [
  "#7c6af6", // purple
  "#f472b6", // pink
  "#60a5fa", // blue
  "#fb923c", // orange
  "#4ade80", // green
  "#facc15", // yellow
  "#a78bfa", // lavender
  "#f87171", // red
  "#2dd4bf", // teal
  "#e879f9", // magenta
];

function agentColor(index: number): string {
  return AGENT_PALETTE[index % AGENT_PALETTE.length];
}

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
  return s.length <= max ? s : s.slice(0, max) + "…";
}

interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  agent: Agent;
}

interface EdgeInfo {
  key: string;
  source: string;
  target: string;
  label: string;
  event: string;
  color: string;
  messageId: number;
  isBroadcast: boolean;
  curveOffset: number; // perpendicular offset for parallel edges
}

// Compute a quadratic bezier path with perpendicular offset for parallel edges
function computeCurvePath(d: EdgeInfo, nodes: SimNode[]): string {
  const src = nodes.find((n) => n.id === d.source);
  const tgt = nodes.find((n) => n.id === d.target);
  if (!src || !tgt || src.x == null || tgt.x == null) return "";

  const sx = src.x!, sy = src.y!;
  const tx = tgt.x!, ty = tgt.y!;

  if (d.curveOffset === 0) {
    // Straight line
    return `M${sx},${sy} L${tx},${ty}`;
  }

  // Perpendicular offset at midpoint for the control point
  const mx = (sx + tx) / 2;
  const my = (sy + ty) / 2;
  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  // Perpendicular unit vector
  const px = -dy / len;
  const py = dx / len;

  const cx = mx + px * d.curveOffset;
  const cy = my + py * d.curveOffset;

  return `M${sx},${sy} Q${cx},${cy} ${tx},${ty}`;
}

// Label position: at the midpoint of the curve (on the control point side)
function computeLabelPos(d: EdgeInfo, nodes: SimNode[]): { x: number; y: number } | null {
  const src = nodes.find((n) => n.id === d.source);
  const tgt = nodes.find((n) => n.id === d.target);
  if (!src || !tgt || src.x == null || tgt.x == null) return null;

  const sx = src.x!, sy = src.y!;
  const tx = tgt.x!, ty = tgt.y!;
  const mx = (sx + tx) / 2;
  const my = (sy + ty) / 2;

  if (d.curveOffset === 0) {
    return { x: mx, y: my - 8 };
  }

  const dx = tx - sx;
  const dy = ty - sy;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const px = -dy / len;
  const py = dx / len;

  // Place label at 50% along the curve (which is at the control point offset / 2)
  return {
    x: mx + px * d.curveOffset * 0.5,
    y: my + py * d.curveOffset * 0.5 - 6,
  };
}

interface Props {
  data: TeamData;
  selectedMessages: Message[];
}

export function TeamDiagram({ data, selectedMessages }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<d3.Simulation<SimNode, undefined> | null>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  // Initialize SVG structure + simulation once
  useEffect(() => {
    const svg = d3.select(svgRef.current!);
    const container = containerRef.current!;
    const { width, height } = container.getBoundingClientRect();

    svg.attr("width", width).attr("height", height);

    // Zoom/pan
    const g = svg.append("g").attr("class", "canvas");
    const zoom = d3.zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.2, 3])
      .on("zoom", (e) => g.attr("transform", e.transform));
    svg.call(zoom);
    // Center initially
    svg.call(zoom.transform, d3.zoomIdentity.translate(width / 2, height / 2));
    zoomRef.current = zoom;

    // Arrow marker
    svg.append("defs").append("marker")
      .attr("id", "arrowhead")
      .attr("viewBox", "0 0 10 6")
      .attr("refX", 10)
      .attr("refY", 3)
      .attr("markerWidth", 8)
      .attr("markerHeight", 5)
      .attr("orient", "auto")
      .append("path")
      .attr("d", "M0,0 L10,3 L0,6 Z")
      .attr("fill", "#555");

    // Layers
    g.append("g").attr("class", "edges-layer");
    g.append("g").attr("class", "nodes-layer");

    // Force simulation
    const sim = d3.forceSimulation<SimNode>()
      .force("charge", d3.forceManyBody().strength(-800))
      .force("center", d3.forceCenter(0, 0).strength(0.05))
      .force("collision", d3.forceCollide().radius(80))
      .force("x", d3.forceX(0).strength(0.03))
      .force("y", d3.forceY(0).strength(0.03))
      .alphaDecay(0.02)
      .on("tick", () => tickRender());

    simRef.current = sim;

    // Handle resize
    const observer = new ResizeObserver(() => {
      const { width: w, height: h } = container.getBoundingClientRect();
      svg.attr("width", w).attr("height", h);
    });
    observer.observe(container);

    return () => {
      observer.disconnect();
      sim.stop();
    };
  }, []);

  // Tick renderer — updates node + edge positions
  const tickRender = useCallback(() => {
    const svg = d3.select(svgRef.current!);
    const g = svg.select(".canvas");

    // Update node positions
    g.select(".nodes-layer").selectAll<SVGGElement, SimNode>(".node-g")
      .attr("transform", (d) => `translate(${d.x},${d.y})`);

    // Update edge paths (curved)
    g.select(".edges-layer").selectAll<SVGPathElement, EdgeInfo>(".edge-path")
      .attr("d", (d) => computeCurvePath(d, nodesRef.current));

    g.select(".edges-layer").selectAll<SVGGElement, EdgeInfo>(".edge-label-g")
      .each(function (d) {
        const pos = computeLabelPos(d, nodesRef.current);
        if (!pos) return;
        const grp = d3.select(this);
        const textEl = grp.select<SVGTextElement>(".edge-label-text")
          .attr("x", pos.x).attr("y", pos.y);
        const bbox = textEl.node()?.getBBox();
        if (bbox) {
          grp.select(".edge-label-bg")
            .attr("x", bbox.x - 4)
            .attr("y", bbox.y - 2)
            .attr("width", bbox.width + 8)
            .attr("height", bbox.height + 4);
        }
      });
  }, []);

  // Update nodes when agents change
  useEffect(() => {
    const sim = simRef.current;
    if (!sim) return;

    const svg = d3.select(svgRef.current!);
    const nodesLayer = svg.select(".canvas .nodes-layer");
    const agents = data.agents;

    // Merge existing positions
    const existingMap = new Map(nodesRef.current.map((n) => [n.id, n]));
    const newNodes: SimNode[] = agents.map((agent, i) => {
      const existing = existingMap.get(agent.agent_name);
      if (existing) {
        existing.agent = agent; // update status etc.
        return existing;
      }
      // New agent — place in circle
      const angle = (2 * Math.PI * i) / agents.length - Math.PI / 2;
      const r = 180;
      return {
        id: agent.agent_name,
        agent,
        x: r * Math.cos(angle),
        y: r * Math.sin(angle),
      };
    });
    nodesRef.current = newNodes;

    // D3 join for nodes
    const nodeSelection = nodesLayer.selectAll<SVGGElement, SimNode>(".node-g")
      .data(newNodes, (d) => d.id);

    nodeSelection.exit().transition().duration(200).style("opacity", 0).remove();

    const enter = nodeSelection.enter().append("g")
      .attr("class", "node-g")
      .style("cursor", "grab")
      .attr("transform", (d) => `translate(${d.x},${d.y})`);

    // Icon circle
    enter.append("circle")
      .attr("class", "node-icon")
      .attr("r", 22)
      .attr("stroke-width", 2.5);

    // Agent initial inside circle
    enter.append("text")
      .attr("class", "node-initial")
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "central")
      .attr("font-size", 18)
      .attr("font-weight", 700)
      .attr("pointer-events", "none")
      .attr("font-family", "Inter, sans-serif");

    // Name label below
    enter.append("text")
      .attr("class", "node-name")
      .attr("y", 38)
      .attr("text-anchor", "middle")
      .attr("font-size", 14)
      .attr("font-weight", 600)
      .attr("font-family", "Inter, sans-serif");

    // Session ID (truncated)
    enter.append("text")
      .attr("class", "node-session")
      .attr("y", 54)
      .attr("text-anchor", "middle")
      .attr("font-size", 9)
      .attr("fill", "#666688")
      .attr("font-family", "monospace");

    // Status indicator
    enter.append("circle")
      .attr("class", "node-status-dot")
      .attr("cx", 16)
      .attr("cy", -16)
      .attr("r", 5)
      .attr("stroke", "#0f0f13")
      .attr("stroke-width", 2);

    // Drag behavior
    const drag = d3.drag<SVGGElement, SimNode>()
      .on("start", (event, d) => {
        if (!event.active) sim.alphaTarget(0.3).restart();
        d.fx = d.x;
        d.fy = d.y;
        d3.select(event.sourceEvent.target.closest(".node-g")).style("cursor", "grabbing");
      })
      .on("drag", (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
      })
      .on("end", (event, d) => {
        if (!event.active) sim.alphaTarget(0);
        d.fx = null;
        d.fy = null;
        d3.select(event.sourceEvent.target.closest(".node-g")).style("cursor", "grab");
      });

    enter.call(drag);

    // Update all (enter + existing)
    const merged = enter.merge(nodeSelection);

    // Build agent index map for consistent colors
    const agentIndexMap = new Map<string, number>();
    agents.forEach((a, i) => agentIndexMap.set(a.agent_name, i));

    merged.select(".node-icon")
      .attr("fill", (d) => {
        const c = agentColor(agentIndexMap.get(d.id) || 0);
        return c + "18"; // very transparent fill
      })
      .attr("stroke", (d) => agentColor(agentIndexMap.get(d.id) || 0));

    merged.select(".node-initial")
      .text((d) => d.agent.agent_name[0].toUpperCase())
      .attr("fill", (d) => agentColor(agentIndexMap.get(d.id) || 0));

    merged.select(".node-name")
      .text((d) => d.agent.agent_name)
      .attr("fill", (d) => agentColor(agentIndexMap.get(d.id) || 0));

    merged.select(".node-session")
      .text((d) => d.agent.session_id.slice(0, 12) + "…");

    merged.select(".node-status-dot")
      .attr("fill", (d) => STATUS_COLORS[d.agent.status] || "#888");

    // Also reapply drag to merged selection (for existing nodes)
    merged.call(drag);

    // Restart simulation with new nodes
    sim.nodes(newNodes);
    sim.alpha(0.3).restart();
  }, [data.agents.map((a) => `${a.agent_name}:${a.status}`).join(",")]);

  // Update edges when selectedMessages change — NO re-layout
  useEffect(() => {
    const svg = d3.select(svgRef.current!);
    const edgesLayer = svg.select(".canvas .edges-layer");
    const agentNames = new Set(data.agents.map((a) => a.agent_name));

    // Build edge data
    const edgeData: EdgeInfo[] = [];
    for (const msg of selectedMessages) {
      let payload: ParsedPayload = { event: "unknown" };
      try { payload = JSON.parse(msg.payload); } catch {}

      const event = payload.event;
      const color = EVENT_COLORS[event] || "#7c6af6";
      const content = payload.content ? truncate(payload.content, 35) : "";
      const label = `#${msg.message_id} ${event}`;

      if (msg.to_agent === "all" || !msg.to_agent) {
        for (const name of agentNames) {
          if (name !== msg.from_agent) {
            edgeData.push({
              key: `${msg.message_id}-${msg.from_agent}-${name}`,
              source: msg.from_agent,
              target: name,
              label,
              event,
              color,
              messageId: msg.message_id,
              isBroadcast: true,
              curveOffset: 0,
            });
          }
        }
      } else if (agentNames.has(msg.to_agent)) {
        edgeData.push({
          key: `${msg.message_id}-${msg.from_agent}-${msg.to_agent}`,
          source: msg.from_agent,
          target: msg.to_agent,
          label,
          event,
          color,
          messageId: msg.message_id,
          isBroadcast: false,
          curveOffset: 0,
        });
      }
    }

    // Per-color arrowhead markers
    const defs = svg.select("defs");
    const usedColors = new Set(edgeData.map((e) => e.color));
    usedColors.forEach((color) => {
      const id = `arrow-${color.replace("#", "")}`;
      if (defs.select(`#${id}`).empty()) {
        defs.append("marker")
          .attr("id", id)
          .attr("viewBox", "0 0 10 6")
          .attr("refX", 28)
          .attr("refY", 3)
          .attr("markerWidth", 8)
          .attr("markerHeight", 5)
          .attr("orient", "auto")
          .append("path")
          .attr("d", "M0,0 L10,3 L0,6 Z")
          .attr("fill", color);
      }
    });

    // Compute curve offsets for parallel edges between same node pairs
    // Group by UNDIRECTED pair, but assign offsets so same-direction edges
    // are adjacent and opposite-direction edges go to opposite sides.
    const pairEdges = new Map<string, EdgeInfo[]>();
    for (const e of edgeData) {
      const pairKey = [e.source, e.target].sort().join("|");
      if (!pairEdges.has(pairKey)) pairEdges.set(pairKey, []);
      pairEdges.get(pairKey)!.push(e);
    }
    for (const [, edges] of pairEdges) {
      // Sort so same-direction edges are grouped together
      edges.sort((a, b) => {
        const dirA = `${a.source}->${a.target}`;
        const dirB = `${b.source}->${b.target}`;
        if (dirA !== dirB) return dirA < dirB ? -1 : 1;
        return a.messageId - b.messageId;
      });
      const total = edges.length;
      if (total <= 1) return; // single edge stays straight (curveOffset=0)
      // For 2 edges: offsets -40, 40. For 3: -50, 0, 50. etc.
      const spacing = 80;
      edges.forEach((e, idx) => {
        e.curveOffset = (idx - (total - 1) / 2) * spacing;
      });
    }

    // D3 join for edge paths (curved)
    const paths = edgesLayer.selectAll<SVGPathElement, EdgeInfo>(".edge-path")
      .data(edgeData, (d) => d.key);

    paths.exit().transition().duration(200).style("opacity", 0).remove();

    const pathEnter = paths.enter().append("path")
      .attr("class", "edge-path")
      .attr("fill", "none")
      .style("opacity", 0);

    pathEnter.transition().duration(300).style("opacity", 1);

    const pathMerge = pathEnter.merge(paths)
      .attr("stroke", (d) => d.color)
      .attr("stroke-width", 2)
      .attr("stroke-dasharray", (d) => d.isBroadcast ? "6,4" : "none")
      .attr("marker-end", (d) => `url(#arrow-${d.color.replace("#", "")})`)
      .attr("d", (d) => computeCurvePath(d, nodesRef.current));

    // D3 join for edge label groups (background rect + text)
    const labelGroups = edgesLayer.selectAll<SVGGElement, EdgeInfo>(".edge-label-g")
      .data(edgeData, (d) => d.key);

    labelGroups.exit().transition().duration(200).style("opacity", 0).remove();

    const labelEnter = labelGroups.enter().append("g")
      .attr("class", "edge-label-g")
      .attr("pointer-events", "none")
      .style("opacity", 0);

    labelEnter.append("rect")
      .attr("class", "edge-label-bg")
      .attr("rx", 3)
      .attr("fill", "#0f0f13")
      .attr("fill-opacity", 0.85)
      .attr("stroke-width", 0.5);

    labelEnter.append("text")
      .attr("class", "edge-label-text")
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "central")
      .attr("font-size", 10)
      .attr("font-weight", 500)
      .attr("font-family", "Inter, sans-serif");

    labelEnter.transition().duration(300).style("opacity", 1);

    const labelMerge = labelEnter.merge(labelGroups);

    labelMerge.select(".edge-label-text")
      .attr("fill", (d) => d.color)
      .text((d) => d.label);

    // Position labels and size background rects
    labelMerge.each(function (d) {
      const pos = computeLabelPos(d, nodesRef.current);
      if (!pos) return;
      const g = d3.select(this);
      const textEl = g.select<SVGTextElement>(".edge-label-text")
        .attr("x", pos.x).attr("y", pos.y);
      const bbox = textEl.node()?.getBBox();
      if (bbox) {
        g.select(".edge-label-bg")
          .attr("x", bbox.x - 4)
          .attr("y", bbox.y - 2)
          .attr("width", bbox.width + 8)
          .attr("height", bbox.height + 4)
          .attr("stroke", d.color + "40");
      }
    });

  }, [selectedMessages, data.agents]);

  return (
    <div ref={containerRef} style={{ width: "100%", height: "100%", overflow: "hidden", background: "var(--bg)" }}>
      <svg ref={svgRef} />
    </div>
  );
}
