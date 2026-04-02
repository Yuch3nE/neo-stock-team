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

const NODE_WIDTH = 220;
const NODE_HEIGHT = 85;

function getStatusStyle(status?: string) {
  switch (status) {
    case "running":
      return { background: "#e0f2fe", border: "#3b82f6", shadow: "0 0 12px rgba(59,130,246,0.4)", text: "工作中" };
    case "completed":
      return { background: "#dcfce7", border: "#22c55e", shadow: "none", text: "工作完毕" };
    case "failed":
      return { background: "#fee2e2", border: "#ef4444", shadow: "none", text: "失败" };
    default:
      return { background: "#f1f5f9", border: "#cbd5e1", shadow: "none", text: "待开工" };
  }
}

function buildGraph(steps: StepConfig[], stepStatuses?: Record<string, string>) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 60, ranksep: 80 });

  const nodes: Node[] = steps.map((step) => {
    const status = stepStatuses?.[step.id];
    const statusStyle = getStatusStyle(status);
    const statusText = statusStyle.text;
    return {
      id: step.id,
      type: "default",
      position: { x: 0, y: 0 },
      data: {
        label: (
          <div className="flex flex-col flex-1 p-2 bg-white dark:bg-slate-800 rounded-[10px] text-slate-800 dark:text-slate-200">
            <div className="flex items-center justify-between mb-1">
              <span className="truncate text-sm font-semibold">{step.id}</span>
              <span className="flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full" style={{ backgroundColor: statusStyle.background + '20', color: statusStyle.background }}>
                <span className="relative flex h-1.5 w-1.5">
                  {(status === 'running') && <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ backgroundColor: statusStyle.background }}></span>}
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5" style={{ backgroundColor: statusStyle.background }}></span>
                </span>
                {statusText}
              </span>
            </div>
            <div className="flex flex-col gap-0.5 text-left">
              {step.department && <div className="truncate text-xs text-slate-500 dark:text-slate-400">🏢 {step.department}</div>}
              {step.agent && <div className="truncate text-xs text-slate-500 dark:text-slate-400">🤖 {step.agent}</div>}
            </div>
          </div>
        ),
      },
      style: {
        background: "transparent",
        color: "currentColor",
        border: `1px solid ${statusStyle.border}`,
        borderRadius: "12px",
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        boxShadow: statusStyle.shadow,
        padding: "2px",
        display: "flex",
        flexDirection: "column",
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
