"use client";

import { useCallback, useEffect } from "react";
import dagre from "@dagrejs/dagre";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  type Node,
  type Edge,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { StepConfig } from "@/types/api";

interface DagPreviewProps {
  steps: StepConfig[];
  stepStatuses?: Record<string, string>;
}

const NODE_WIDTH = 200;
const NODE_HEIGHT = 60;

function getStatusColor(status?: string) {
  switch (status) {
    case "running":
      return "#3b82f6";
    case "completed":
      return "#22c55e";
    case "failed":
      return "#ef4444";
    default:
      return "#94a3b8";
  }
}

function buildGraph(steps: StepConfig[], stepStatuses?: Record<string, string>) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 60, ranksep: 100 });

  const nodes: Node[] = steps.map((step) => ({
    id: step.id,
    type: "default",
    position: { x: 0, y: 0 },
    data: {
      label: (
        <div className="text-xs font-medium truncate px-1">
          {step.id}
          {step.agent && <div className="text-[10px] opacity-60 truncate">agent</div>}
          {step.department && <div className="text-[10px] opacity-60 truncate">dept</div>}
        </div>
      ),
    },
    style: {
      background: getStatusColor(stepStatuses?.[step.id]),
      color: "white",
      border: "1px solid rgba(255,255,255,0.2)",
      borderRadius: "8px",
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
    },
  }));

  const edges: Edge[] = [];
  steps.forEach((step) => {
    step.depends_on.forEach((dep) => {
      edges.push({
        id: `${dep}->${step.id}`,
        source: dep,
        target: step.id,
        animated: stepStatuses?.[step.id] === "running",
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
    return (
      <div className="flex h-48 items-center justify-center border rounded-lg text-muted-foreground text-sm">
        添加 Step 后显示 DAG 预览
      </div>
    );
  }

  return (
    <div className="h-64 border rounded-lg overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        fitView
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background />
        <Controls showInteractive={false} />
        <MiniMap pannable={false} zoomable={false} />
      </ReactFlow>
    </div>
  );
}
