"use client";

import { useCallback, useEffect, useMemo } from "react";
import dagre from "@dagrejs/dagre";
import { ReactFlow, Background, Controls, useNodesState, useEdgesState, Position, type Node, type Edge } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { StepConfig } from "@/types/api";
import { useDepartments } from "@/hooks/use-departments";
import { useAgents } from "@/hooks/use-agents";

interface DagPreviewProps {
  steps: StepConfig[];
  stepStatuses?: Record<string, string>;
  onNodeClick?: (stepId: string) => void;
  selectedStepId?: string | null;
  height?: number | string;
}

const NODE_WIDTH = 260;
const NODE_HEIGHT = 100;

function getStatusStyle(status?: string) {
  switch (status) {
    case "running":
      return { background: "#e0f2fe", border: "#3b82f6", shadow: "0 4px 12px rgba(59,130,246,0.2)", text: "工作中" };
    case "completed":
      return { background: "#dcfce7", border: "#22c55e", shadow: "0 2px 8px rgba(34,197,94,0.15)", text: "工作完毕" };
    case "failed":
      return { background: "#fee2e2", border: "#ef4444", shadow: "0 2px 8px rgba(239,68,68,0.15)", text: "失败" };
    default:
      return { background: "#f8fafc", border: "#cbd5e1", shadow: "0 1px 3px rgba(0,0,0,0.05)", text: "待开工" };
  }
}

function buildGraph(
  steps: StepConfig[], 
  stepStatuses: Record<string, string> | undefined,
  deptMap: Record<string, string>,
  agentMap: Record<string, string>,
  selectedStepId?: string | null
) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 50, ranksep: 80 });

  const nodes: Node[] = steps.map((step) => {
    const status = stepStatuses?.[step.id];
    const statusStyle = getStatusStyle(status);
    const statusText = statusStyle.text;
    const isSelected = step.id === selectedStepId;
    
    const deptName = step.department ? (deptMap[step.department] || step.department) : "未分配部门";
    const agentName = step.agent ? (agentMap[step.agent] || step.agent) : "未分配 Agent";

    return {
      id: step.id,
      type: "default",
      position: { x: 0, y: 0 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: {
        label: (
          <div className="flex flex-col flex-1 h-full w-full bg-white dark:bg-slate-900 rounded-[12px] text-slate-800 dark:text-slate-100 overflow-hidden relative shadow-sm transition-all">
            {/* 侧边状态指示条 */}
            <div className="absolute left-0 top-0 bottom-0 w-[6px]" style={{ backgroundColor: statusStyle.border }} />
            
            <div className="flex flex-col p-3 pl-4 h-full">
              <div className="flex items-start justify-between mb-1 gap-2">
                <span className="truncate text-base font-bold tracking-wide" title={deptName}>
                  {deptName}
                </span>
                <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold px-2 py-0.5 rounded-full" 
                      style={{ 
                        backgroundColor: statusStyle.background === "transparent" ? "#f1f5f9" : statusStyle.background, 
                        color: statusStyle.border === "#cbd5e1" ? "#64748b" : statusStyle.border, 
                        border: `1px solid ${statusStyle.border}40` 
                      }}>
                  <span className="relative flex h-2 w-2">
                    {(status === 'running') && <span className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75" style={{ backgroundColor: statusStyle.border }}></span>}
                    <span className="relative inline-flex rounded-full h-2 w-2" style={{ backgroundColor: statusStyle.border }}></span>
                  </span>
                  <span style={{ transform: 'translateY(0.5px)' }}>{statusText}</span>
                </span>
              </div>
              
              <div className="flex flex-col gap-1.5 text-left mt-auto">
                <div className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
                  <span className="opacity-80 text-[14px]">🤖</span>
                  <span className="truncate font-medium leading-none" title={agentName}>{agentName}</span>
                </div>
                <div className="truncate text-[10px] text-slate-400 dark:text-slate-500 font-mono leading-none tracking-tight">
                  <span className="opacity-50">#</span> {step.id}
                </div>
              </div>
            </div>
          </div>
        ),
      },
      style: {
        background: "transparent",
        color: "currentColor",
        border: "none",
        borderRadius: "14px",
        outline: isSelected ? `2px solid ${statusStyle.border}` : `1px solid ${statusStyle.border}40`,
        outlineOffset: isSelected ? "2px" : "0px",
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        boxShadow: isSelected ? `0 0 0 6px ${statusStyle.border}15` : statusStyle.shadow,
        padding: 0,
        display: "flex",
        flexDirection: "column",
        cursor: "pointer",
        transition: "all 0.2s ease-in-out",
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
          stroke: stepStatuses?.[step.id] === "running" ? "#3b82f6" : "#cbd5e1",
          strokeWidth: stepStatuses?.[step.id] === "running" ? 2.5 : 1.5,
        },
      });
    });
  });

  // 找出入口节点（没有被任何步骤 depends_on 的节点中，自身 depends_on 为空的）
  const allStepIds = new Set(steps.map((s) => s.id));
  const rootSteps = steps.filter((s) => s.depends_on.length === 0);
  const leafSteps = steps.filter((s) => !steps.some((o) => o.depends_on.includes(s.id)));

  // 添加 Start / End 节点
  const startNodeId = "__start__";
  const endNodeId = "__end__";

  const startNode: Node = {
    id: startNodeId,
    type: "default",
    position: { x: 0, y: 0 },
    sourcePosition: Position.Right,
    data: {
      label: (
        <div className="flex items-center justify-center h-full w-full text-white text-sm font-bold tracking-widest">
          开始
        </div>
      ),
    },
    style: {
      background: "#0ea5e9",
      color: "white",
      border: "none",
      borderRadius: "999px",
      width: 72,
      height: 36,
      padding: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
      cursor: "default",
    },
  };
  const endNode: Node = {
    id: endNodeId,
    type: "default",
    position: { x: 0, y: 0 },
    targetPosition: Position.Left,
    data: {
      label: (
        <div className="flex items-center justify-center h-full w-full text-white text-sm font-bold tracking-widest">
          结束
        </div>
      ),
    },
    style: {
      background: "#8b5cf6",
      color: "white",
      border: "none",
      borderRadius: "999px",
      width: 72,
      height: 36,
      padding: 0,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      boxShadow: "0 2px 6px rgba(0,0,0,0.15)",
      cursor: "default",
    },
  };
  nodes.unshift(startNode);
  nodes.push(endNode);

  // Start → 根节点
  rootSteps.forEach((s) => {
    edges.push({
      id: `${startNodeId}->${s.id}`,
      source: startNodeId,
      target: s.id,
      style: { stroke: "#94a3b8", strokeWidth: 1.5 },
    });
  });

  // 叶节点 → End
  leafSteps.forEach((s) => {
    edges.push({
      id: `${s.id}->${endNodeId}`,
      source: s.id,
      target: endNodeId,
      style: { stroke: "#94a3b8", strokeWidth: 1.5 },
    });
  });

  // 布局计算（start/end 节点尺寸不同，单独设定）
  nodes.forEach((n) => {
    const w = n.id === "__start__" || n.id === "__end__" ? 72 : NODE_WIDTH;
    const h = n.id === "__start__" || n.id === "__end__" ? 36 : NODE_HEIGHT;
    g.setNode(n.id, { width: w, height: h });
  });
  edges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  const layoutedNodes = nodes.map((n) => {
    const nodeWithPosition = g.node(n.id);
    const w = n.id === "__start__" || n.id === "__end__" ? 72 : NODE_WIDTH;
    const h = n.id === "__start__" || n.id === "__end__" ? 36 : NODE_HEIGHT;
    return {
      ...n,
      position: {
        x: nodeWithPosition.x - w / 2,
        y: nodeWithPosition.y - h / 2,
      },
    };
  });

  return { nodes: layoutedNodes, edges };
}

export function DagPreview({ steps, stepStatuses, onNodeClick, selectedStepId, height = "100%" }: DagPreviewProps) {
  const { data: departments } = useDepartments();
  const { data: agents } = useAgents();

  const deptMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (departments) departments.forEach((d) => (map[d.id] = d.name));
    return map;
  }, [departments]);

  const agentMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (agents) agents.forEach((a) => (map[a.id] = a.name));
    return map;
  }, [agents]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);

  const rebuild = useCallback(() => {
    const { nodes: n, edges: e } = buildGraph(steps, stepStatuses, deptMap, agentMap, selectedStepId);
    setNodes(n);
    setEdges(e);
  }, [steps, stepStatuses, deptMap, agentMap, selectedStepId, setNodes, setEdges]);

  useEffect(() => {
    rebuild();
  }, [rebuild]);

  const handleNodeClick = useCallback((evt: React.MouseEvent, node: Node) => {
    if (onNodeClick) {
      onNodeClick(node.id);
    }
  }, [onNodeClick]);

  if (!steps.length) {
    return <div className="flex h-48 items-center justify-center rounded-lg border text-sm text-muted-foreground">添加 Step 后显示 DAG 预览</div>;
  }

  return (
    <div style={{ width: "100%", height }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeClick={onNodeClick ? handleNodeClick : undefined}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={!!onNodeClick}
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background color="#94a3b8" gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
