"use client";

import { useCallback, useEffect } from "react";
import dagre from "@dagrejs/dagre";
import { ReactFlow, Background, Controls, useNodesState, useEdgesState, type Node, type Edge } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { StepConfig } from "@/types/api";

interface DagPreviewProps {
  steps: StepConfig[];
  stepStatuses?: Record<string, string>;
}

const NODE_WIDTH = 180;
const NODE_HEIGHT = 50;

function getStatusStyle(status?: string) {
  switch (status) {
    case "running":
      return { background: "#3b82f6", border: "2px solid #60a5fa", shadow: "0 0 12px rgba(59,130,246,0.4)" };
    case "completed":
      return { background: "#22c55e", border: "2px solid #4ade80", shadow: "none" };
    case "failed":
      return { background: "#ef4444", border: "2px solid #f87171", shadow: "none" };
    default:
      return { background: "#475569", border: "2px solid #64748b", shadow: "none" };
  }
}

function getStatusIcon(status?: string) {
  switch (status) {
    case "running":
      return "⏳";
    case "completed":
      return "✅";
    case "failed":
      return "❌";
    default:
      return "⏸";
  }
}

function buildGraph(steps: StepConfig[], stepStatuses?: Record<string, string>) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "TB", nodesep: 40, ranksep: 60 });

  const nodes: Node[] = steps.map((step) => {
    const statusStyle = getStatusStyle(stepStatuses?.[step.id]);
    const icon = getStatusIcon(stepStatuses?.[step.id]);
    return {
      id: step.id,
      type: "default",
      position: { x: 0, y: 0 },
      data: {
        label: (
          <div className="flex items-center gap-1.5 px-2">
            <span className="text-xs">{icon}</span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold leading-tight">{step.id}</div>
              {step.department && <div className="truncate text-[10px] leading-tight opacity-75">📁 {step.department}</div>}
              {step.agent && <div className="truncate text-[10px] leading-tight opacity-75">🤖 {step.agent}</div>}
            </div>
          </div>
        ),
      },
      style: {
        background: statusStyle.background,
        color: "white",
        border: statusStyle.border,
        borderRadius: "10px",
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        boxShadow: statusStyle.shadow,
        fontSize: "12px",
        padding: 0,
        display: "flex",
        alignItems: "center",
      },
    };
  });

  const edges: Edge[] = [];
  steps.forEach((step) => {
    step.depends_on.forEach((dep) => {
      edges.push({
        id: `${dep}->${step.id}`,
        source: dep,
        target: step.id,
        animated: stepStatuses?.[step.id] === "running",
        style: {
          stroke: stepStatuses?.[step.id] === "running" ? "#3b82f6" : "#94a3b8",
          strokeWidth: stepStatuses?.[step.id] === "running" ? 2 : 1.5,
        },
      });
    });
  });

  // 布局计算
  nodes.forEach((n) => g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
  edges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  const layoutedNodes = nodes.map((n) => {
    const nodeWithPosition = g.node(n.id);
    return {
      ...n,
      position: {
        x: nodeWithPosition.x - NODE_WIDTH / 2,
        y: nodeWithPosition.y - NODE_HEIGHT / 2,
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

export function DagPreview({ steps, stepStatuses }: DagPreviewProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const rebuild = useCallback(() => {
    const { nodes: n, edges: e } = buildGraph(steps, stepStatuses);
    setNodes(n);
    setEdges(e);
  }, [steps, stepStatuses, setNodes, setEdges]);

  useEffect(() => {
    rebuild();
  }, [rebuild]);

  if (!steps.length) {
    return <div className="flex h-48 items-center justify-center rounded-lg border text-sm text-muted-foreground">添加 Step 后显示 DAG 预览</div>;
  }

  return (
    <div className="h-64 overflow-hidden rounded-lg border bg-slate-950/50">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#334155" gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
