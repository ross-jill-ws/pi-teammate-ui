import React, { useEffect, useRef, useCallback } from "react";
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

    g.select(".edges-layer").selectAll<SVGTextElement, EdgeInfo>(".edge-label-text")
      .each(function (d) {
        const pos = computeLabelPos(d, nodesRef.current);
        if (pos) d3.select(this).attr("x", pos.x).attr("y", pos.y);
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
      .attr("r", 20)
      .attr("stroke-width", 2.5);

    // Status emoji inside circle
    enter.append("text")
      .attr("class", "node-emoji")
      .attr("text-anchor", "middle")
      .attr("dominant-baseline", "central")
      .attr("font-size", 18)
      .attr("pointer-events", "none")
      .text("🤖");

    // Name label below
    enter.append("text")
      .attr("class", "node-name")
      .attr("y", 38)
      .attr("text-anchor", "middle")
      .attr("font-size", 14)
      .attr("font-weight", 600)
      .attr("fill", "#e4e4ef")
      .attr("font-family", "Inter, sans-serif");

    // Status label
    enter.append("text")
      .attr("class", "node-status")
      .attr("y", 54)
      .attr("text-anchor", "middle")
      .attr("font-size", 10)
      .attr("font-family", "Inter, sans-serif");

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

    merged.select(".node-icon")
      .attr("fill", (d) => {
        const c = STATUS_COLORS[d.agent.status] || "#888";
        return c + "20"; // very transparent fill
      })
      .attr("stroke", (d) => STATUS_COLORS[d.agent.status] || "#888");

    merged.select(".node-name").text((d) => d.agent.agent_name);

    merged.select(".node-status")
      .text((d) => d.agent.status)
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
              isBroadcast: true,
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
          isBroadcast: false,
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
    const pairCounts = new Map<string, number>();
    const pairIndex = new Map<string, number>();
    for (const e of edgeData) {
      const pairKey = [e.source, e.target].sort().join("|");
      const idx = pairCounts.get(pairKey) || 0;
      pairIndex.set(e.key, idx);
      pairCounts.set(pairKey, idx + 1);
    }
    for (const e of edgeData) {
      const pairKey = [e.source, e.target].sort().join("|");
      const total = pairCounts.get(pairKey) || 1;
      const idx = pairIndex.get(e.key) || 0;
      // Spread edges evenly: -30, 0, 30 for 3 edges; -20, 20 for 2, etc.
      e.curveOffset = total === 1 ? 0 : (idx - (total - 1) / 2) * 40;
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
      .attr("stroke-width", 1.5)
      .attr("stroke-dasharray", (d) => d.isBroadcast ? "4,3" : "none")
      .attr("marker-end", (d) => `url(#arrow-${d.color.replace("#", "")})`)
      .attr("d", (d) => computeCurvePath(d, nodesRef.current));

    // D3 join for edge labels
    const labels = edgesLayer.selectAll<SVGTextElement, EdgeInfo>(".edge-label-text")
      .data(edgeData, (d) => d.key);

    labels.exit().transition().duration(200).style("opacity", 0).remove();

    const labelEnter = labels.enter().append("text")
      .attr("class", "edge-label-text")
      .attr("text-anchor", "middle")
      .attr("font-size", 9)
      .attr("font-family", "Inter, sans-serif")
      .attr("pointer-events", "none")
      .style("opacity", 0);

    labelEnter.transition().duration(300).style("opacity", 1);

    const labelMerge = labelEnter.merge(labels)
      .attr("fill", (d) => d.color)
      .text((d) => d.label);

    labelMerge.each(function (d) {
      const pos = computeLabelPos(d, nodesRef.current);
      if (pos) d3.select(this).attr("x", pos.x).attr("y", pos.y);
    });

  }, [selectedMessages, data.agents]);

  return (
    <div ref={containerRef} style={{ width: "100%", height: "100%", overflow: "hidden", background: "var(--bg)" }}>
      <svg ref={svgRef} />
    </div>
  );
}
