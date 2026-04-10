"use client";

import { useCallback, useEffect, useMemo } from "react";
import { useTheme } from "next-themes";
import dagre from "@dagrejs/dagre";
import {
  ReactFlow,
  Background,
  Controls,
  useNodesState,
  useEdgesState,
  Position,
  MarkerType,
  type Connection,
  type Node,
  type Edge,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { DepartmentResponse, StepConfig } from "@/types/api";
import { useDepartments } from "@/hooks/use-departments";
import { useAgents } from "@/hooks/use-agents";

interface DagPreviewProps {
  steps: StepConfig[];
  collectorAttached?: boolean;
  collectorName?: string;
  stepStatuses?: Record<string, string>;
  onNodeClick?: (stepId: string) => void;
  onEdgeCreate?: (source: string, target: string) => void;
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
  collectorAttached: boolean,
  stepStatuses: Record<string, string> | undefined,
  deptMap: Record<string, string>,
  agentMap: Record<string, string>,
  deptFullMap: Record<string, DepartmentResponse>,
  selectedStepId?: string | null,
  collectorName?: string,
) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 50, ranksep: 120 });

  const nodes: Node[] = steps.map((step) => {
    const status = stepStatuses?.[step.id];
    const statusStyle = getStatusStyle(status);
    const statusText = statusStyle.text;
    const isSelected = step.id === selectedStepId;

    const deptName = step.department ? deptMap[step.department] || step.department : "未分配部门";
    const dept = step.department ? deptFullMap[step.department] : undefined;
    const memberNames = dept?.member_agent_ids?.map((id) => agentMap[id] || id) ?? [];
    const agentName = memberNames.length > 0 ? memberNames.join(" · ") : step.agent ? agentMap[step.agent] || step.agent : "未分配 Agent";

    return {
      id: step.id,
      type: "default",
      position: { x: 0, y: 0 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: {
        label: (
          <div className="relative flex h-full w-full flex-1 flex-col overflow-hidden rounded-[12px] bg-white text-slate-800 shadow-sm transition-all dark:bg-slate-900 dark:text-slate-100">
            {/* 侧边状态指示条 */}
            <div className="absolute top-0 bottom-0 left-0 w-[6px]" style={{ backgroundColor: statusStyle.border }} />

            <div className="flex h-full flex-col p-3 pl-4">
              <div className="mb-1 flex items-start justify-between gap-2">
                <span className="truncate text-base font-bold tracking-wide" title={deptName}>
                  {deptName}
                </span>
                <span
                  className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap"
                  style={{
                    backgroundColor: statusStyle.background === "transparent" ? "#f1f5f9" : statusStyle.background,
                    color: statusStyle.border === "#cbd5e1" ? "#64748b" : statusStyle.border,
                    border: `1px solid ${statusStyle.border}40`,
                  }}
                >
                  <span className="relative flex h-2 w-2">
                    {status === "running" && (
                      <span
                        className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
                        style={{ backgroundColor: statusStyle.border }}
                      ></span>
                    )}
                    <span className="relative inline-flex h-2 w-2 rounded-full" style={{ backgroundColor: statusStyle.border }}></span>
                  </span>
                  <span style={{ transform: "translateY(0.5px)" }}>{statusText}</span>
                </span>
              </div>

              <div className="mt-auto flex flex-col gap-1.5 text-left">
                <div className="flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
                  <span className="text-[14px] opacity-80">🤖</span>
                  <span className="truncate leading-none font-medium" title={agentName}>
                    {agentName}
                  </span>
                </div>
                <div className="truncate font-mono text-[10px] leading-none tracking-tight text-slate-400 dark:text-slate-500">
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

  // 为了确保全局视图统一（如运行历史由于服务端剔除了 __start__ 导致断线），
  // 我们在此进行一次防御性的渲染前补全：找出真正的 root 和 leaf
  const rootSteps = steps.filter((s) => s.depends_on.length === 0 || (s.depends_on.length === 1 && s.depends_on[0] === "__start__"));
  const leafSteps = steps.filter(
    (s) => !steps.some((o) => o.depends_on.includes(s.id)) || (s.depends_on.length === 1 && s.depends_on[0] === "__end__")
  );

  steps.forEach((step) => {
    // 补全缺失的首尾依赖用于视觉呈现
    const displayDepends = [...step.depends_on];
    if (rootSteps.some((r) => r.id === step.id)) {
      if (collectorAttached) {
        // 替换掉 __start__，改为连接到 __collector__
        const startIdx = displayDepends.indexOf("__start__");
        if (startIdx !== -1) displayDepends.splice(startIdx, 1);
        if (!displayDepends.includes("__collector__")) displayDepends.push("__collector__");
      } else {
        if (!displayDepends.includes("__start__")) displayDepends.push("__start__");
      }
    }
    if (leafSteps.some((l) => l.id === step.id) && !displayDepends.includes("__end__")) displayDepends.push("__end__");

    displayDepends.forEach((dep) => {
      // 允许 __end__ 被选作依赖，但在视图上展示为 step.id -> __end__
      const isEnd = dep === "__end__";
      const isStart = dep === "__start__";
      const source = isEnd ? step.id : dep;
      const target = isEnd ? "__end__" : step.id;

      const isRunning = stepStatuses?.[step.id] === "running";

      let color = isRunning ? "#3b82f6" : "#cbd5e1";
      if (!isRunning && (isEnd || isStart)) color = "#94a3b8";

      // 避免重复画线
      if (edges.some((e) => e.source === source && e.target === target)) return;

      edges.push({
        id: `${source}->${target}`,
        source,
        target,
        type: "default", // 全局使用实线贝塞尔曲线
        animated: isRunning,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 15,
          height: 15,
          color: color,
        },
        style: {
          stroke: color,
          strokeWidth: isRunning ? 2.5 : 2,
          strokeDasharray: "none",
        },
      });
    });
  });

  // 添加 Start / End 节点
  const startNodeId = "__start__";
  const collectorNodeId = "__collector__";
  const endNodeId = "__end__";

  const startNode: Node = {
    id: startNodeId,
    type: "input",
    position: { x: 0, y: 0 },
    sourcePosition: Position.Right,
    data: {
      label: (
        <div className="flex h-full w-full items-center justify-center rounded-full bg-emerald-500 font-bold tracking-widest text-white shadow-md ring-2 ring-emerald-500/20 dark:bg-emerald-600">
          开始
        </div>
      ),
    },
    style: {
      background: "transparent",
      border: "none",
      boxShadow: "none",
      width: 72,
      height: 36,
      padding: 0,

      cursor: "default",
    },
  };
  const endNode: Node = {
    id: endNodeId,
    type: "output",
    position: { x: 0, y: 0 },
    targetPosition: Position.Left,
    data: {
      label: (
        <div className="flex h-full w-full items-center justify-center rounded-full bg-slate-500 font-bold tracking-widest text-white shadow-md ring-2 ring-slate-500/20 dark:bg-slate-600">
          结束
        </div>
      ),
    },
    style: {
      background: "transparent",
      border: "none",
      boxShadow: "none",
      width: 72,
      height: 36,
      padding: 0,

      cursor: "default",
    },
  };
  nodes.unshift(startNode);
  if (collectorAttached) {
    const collectorStatus = stepStatuses?.["__collector__"];
    const collectorStyle = getStatusStyle(collectorStatus);
    const displayCollectorName = collectorName || "Collector";
    nodes.push({
      id: collectorNodeId,
      type: "default",
      position: { x: 0, y: 0 },
      sourcePosition: Position.Right,
      targetPosition: Position.Left,
      data: {
        label: (
          <div className="relative flex h-full w-full flex-col justify-center rounded-[12px] border border-amber-300 bg-amber-50 px-4 text-left text-amber-950 shadow-sm dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
            {/* 侧边状态指示条 */}
            <div className="absolute top-0 bottom-0 left-0 w-[6px] rounded-l-[12px]" style={{ backgroundColor: collectorStyle.border }} />
            <div className="flex items-center justify-between gap-2 pl-2">
              <span className="truncate text-sm font-semibold tracking-wide">{displayCollectorName}</span>
              <span
                className="flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap"
                style={{
                  backgroundColor: collectorStyle.background === "transparent" ? "#f1f5f9" : collectorStyle.background,
                  color: collectorStyle.border === "#cbd5e1" ? "#64748b" : collectorStyle.border,
                  border: `1px solid ${collectorStyle.border}40`,
                }}
              >
                <span className="relative flex h-2 w-2">
                  {collectorStatus === "running" && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75" style={{ backgroundColor: collectorStyle.border }}></span>
                  )}
                  <span className="relative inline-flex h-2 w-2 rounded-full" style={{ backgroundColor: collectorStyle.border }}></span>
                </span>
                {collectorStyle.text}
              </span>
            </div>
            <div className="mt-1 pl-2 text-xs opacity-80">数据采集器</div>
          </div>
        ),
      },
      style: {
        background: "transparent",
        border: "none",
        width: NODE_WIDTH,
        height: 76,
        boxShadow: "0 8px 20px rgba(245,158,11,0.12)",
        padding: 0,
        cursor: "pointer",
      },
    });
    edges.push({
      id: `${startNodeId}->${collectorNodeId}`,
      source: startNodeId,
      target: collectorNodeId,
      type: "default",
      markerEnd: { type: MarkerType.ArrowClosed, width: 15, height: 15, color: "#f59e0b" },
      style: { stroke: "#f59e0b", strokeWidth: 2 },
    });
  }
  nodes.push(endNode);

  // 注意：不再隐式自动连接 root 到 Start 或 leaf 到 End。
  // 通过 depends_on 显式连接已在上方的 edges 收集逻辑中完成。

  // 布局计算（start/end 节点尺寸不同，单独设定）
  nodes.forEach((n) => {
    const w = n.id === "__start__" || n.id === "__end__" ? 72 : NODE_WIDTH;
    const h = n.id === "__start__" || n.id === "__end__" ? 36 : n.id === "__collector__" ? 76 : NODE_HEIGHT;
    g.setNode(n.id, { width: w, height: h });
  });
  edges.forEach((e) => g.setEdge(e.source, e.target));
  dagre.layout(g);

  const layoutedNodes = nodes.map((n) => {
    const nodeWithPosition = g.node(n.id);
    const w = n.id === "__start__" || n.id === "__end__" ? 72 : NODE_WIDTH;
    const h = n.id === "__start__" || n.id === "__end__" ? 36 : n.id === "__collector__" ? 76 : NODE_HEIGHT;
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

export function DagPreview({
  steps,
  collectorAttached = false,
  collectorName,
  stepStatuses,
  onNodeClick,
  onEdgeCreate,
  selectedStepId,
  height = "100%",
}: DagPreviewProps) {
  const { resolvedTheme } = useTheme();
  const { data: departments } = useDepartments();
  const { data: agents } = useAgents();

  const deptMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (departments) departments.forEach((d) => (map[d.id] = d.name));
    return map;
  }, [departments]);

  const deptFullMap = useMemo(() => {
    const map: Record<string, DepartmentResponse> = {};
    if (departments) departments.forEach((d) => (map[d.id] = d));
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
    const { nodes: n, edges: e } = buildGraph(steps, collectorAttached, stepStatuses, deptMap, agentMap, deptFullMap, selectedStepId, collectorName);
    setNodes(n);
    setEdges(e);
  }, [steps, collectorAttached, stepStatuses, deptMap, agentMap, deptFullMap, selectedStepId, collectorName, setNodes, setEdges]);

  useEffect(() => {
    rebuild();
  }, [rebuild]);

  const handleNodeClick = useCallback(
    (evt: React.MouseEvent, node: Node) => {
      if (node.id === "__start__" || node.id === "__end__") {
        return;
      }
      if (onNodeClick) {
        onNodeClick(node.id);
      }
    },
    [onNodeClick]
  );

  const handleConnect = useCallback(
    (params: Connection) => {
      if (!onEdgeCreate || !params.source || !params.target) return;
      onEdgeCreate(params.source, params.target);
    },
    [onEdgeCreate]
  );

  if (!steps.length) {
    return <div className="flex h-48 items-center justify-center rounded-lg border text-sm text-muted-foreground">添加 Step 后显示 DAG 预览</div>;
  }

  const containerStyle =
    typeof height === "number"
      ? { width: "100%", height, minHeight: height }
      : {
          width: "100%",
          height,
          minHeight: height === "100%" ? 320 : undefined,
        };

  return (
    <div style={containerStyle}>
      <ReactFlow
        colorMode={resolvedTheme === "dark" ? "dark" : "light"}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onNodeClick={onNodeClick ? handleNodeClick : undefined}
        fitView
        fitViewOptions={{ padding: 0.2 }}
        nodesDraggable={false}
        nodesConnectable={!!onEdgeCreate}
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
