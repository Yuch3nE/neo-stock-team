"use client";

import { useMemo } from "react";
import dagre from "@dagrejs/dagre";
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "next-themes";
import { ArrowDown, ArrowUp, Bot, Brain, CircleDashed, Scale, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { WorkspaceEmptyState } from "@/components/workspace/workspace-empty-state";
import { cn } from "@/lib/utils";
import { getWorkspaceStatusMeta } from "@/lib/workspace-status";
import { type CollaborationRoleModel, type WorkflowCollaborationModel, type WorkflowCollaborationStepModel } from "@/lib/workflow-collaboration";

const NODE_WIDTH = 240;

type WorkflowCollaborationNode = Node<
  {
    step: WorkflowCollaborationStepModel;
  },
  "workflow-step"
>;

function getStepStatusTokens(status: string) {
  const statusMeta = getWorkspaceStatusMeta(status);

  switch (status) {
    case "running":
      return {
        border: "border-primary/40",
        ring: "ring-primary/20",
        badge: statusMeta.badgeVariant,
        dot: "bg-primary",
      };
    case "completed":
      return {
        border: "border-border/80",
        ring: "ring-foreground/10",
        badge: statusMeta.badgeVariant,
        dot: "bg-foreground",
      };
    case "failed":
      return {
        border: "border-destructive/50",
        ring: "ring-destructive/15",
        badge: statusMeta.badgeVariant,
        dot: "bg-destructive",
      };
    default:
      return {
        border: "border-border/70",
        ring: "ring-transparent",
        badge: "outline" as const,
        dot: "bg-muted-foreground/40",
      };
  }
}

function getStatusLabel(status: string) {
  switch (status) {
    case "running":
      return "运行中";
    case "completed":
      return "已完成";
    case "failed":
      return "失败";
    default:
      return "等待中";
  }
}

function getRoleIcon(role: CollaborationRoleModel) {
  if (role.team === "bull") return ArrowUp;
  if (role.team === "bear") return ArrowDown;
  if (role.kind === "manager") return Brain;
  if (role.kind === "judge") return Scale;
  if (role.kind === "agent") return Bot;
  return Users;
}

function WorkflowStepNode({ data, selected }: NodeProps<WorkflowCollaborationNode>) {
  const step = data.step;
  const tokens = getStepStatusTokens(step.status);
  const activeRoles = step.roles.filter((r) => r.status === "running" || r.isStreaming).length;
  const completedRoles = step.roles.filter((r) => r.status === "completed").length;

  return (
    <div
      className={cn(
        "rounded-2xl border bg-card/95 px-4 py-3 text-card-foreground shadow-md ring-1 transition-shadow",
        tokens.border,
        selected ? "ring-primary/35 shadow-lg" : tokens.ring
      )}
    >
      <Handle type="target" position={Position.Left} className="!invisible" />
      <Handle type="source" position={Position.Right} className="!invisible" />
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={cn("h-2 w-2 rounded-full", tokens.dot)} />
            <span className="truncate text-sm font-semibold">{step.title}</span>
          </div>
          {step.currentPhase && (
            <div className="mt-1 truncate text-[11px] text-muted-foreground">{step.currentPhase}</div>
          )}
        </div>
        <Badge variant={tokens.badge} className="shrink-0 text-[10px]">
          {getStatusLabel(step.status)}
        </Badge>
      </div>

      {/* 角色摘要行 */}
      <div className="mt-2.5 flex items-center gap-1.5">
        {step.roles.slice(0, 5).map((role) => {
          const Icon = getRoleIcon(role);
          const isActive = role.isStreaming || role.status === "running";
          const isDone = role.status === "completed";
          return (
            <div
              key={role.key}
              title={role.title}
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-md border text-[10px]",
                isActive
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : isDone
                    ? "border-border/60 bg-foreground/5 text-foreground"
                    : "border-border/40 bg-muted/30 text-muted-foreground"
              )}
            >
              <Icon className="h-3 w-3" />
            </div>
          );
        })}
        {step.roles.length > 5 && (
          <span className="text-[10px] text-muted-foreground">+{step.roles.length - 5}</span>
        )}
        <div className="ml-auto flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <Badge variant="outline" className="px-1.5 py-0 text-[10px]">{step.workMode}</Badge>
          <span className="tabular-nums">{completedRoles}/{step.roles.length}</span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Special node: start / end ---------- */

const SPECIAL_NODE_WIDTH = 100;
const SPECIAL_NODE_HEIGHT = 40;

type SpecialNodeData = { label: string; variant: "start" | "end" };
type SpecialFlowNode = Node<SpecialNodeData, "special">;

function SpecialNode({ data }: NodeProps<SpecialFlowNode>) {
  const isStart = data.variant === "start";
  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-full border px-4 py-2 text-xs font-medium shadow-sm",
        isStart
          ? "border-primary/30 bg-primary/10 text-primary"
          : "border-border/60 bg-muted/40 text-muted-foreground"
      )}
    >
      {isStart && <Handle type="source" position={Position.Right} className="!invisible" />}
      {!isStart && <Handle type="target" position={Position.Left} className="!invisible" />}
      {data.label}
    </div>
  );
}

// nodeTypes defined at module scope — avoids React Flow warning #002 in production.
// For dev HMR, we also memoize in the component below.
const _nodeTypes = {
  "workflow-step": WorkflowStepNode,
  special: SpecialNode,
};

function estimateNodeHeight(step: WorkflowCollaborationStepModel) {
  // Compact node: title row (~40px) + role icon row (~32px) + padding (~20px) + optional phase (~20px)
  return step.currentPhase ? 112 : 92;
}

function buildGraphLayout(model: WorkflowCollaborationModel) {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: "LR",
    nodesep: 32,
    ranksep: 64,
    marginx: 16,
    marginy: 16,
  });

  // Step nodes
  const stepNodes: WorkflowCollaborationNode[] = model.steps.map((step) => ({
    id: step.stepId,
    type: "workflow-step",
    position: { x: 0, y: 0 },
    data: { step },
    draggable: false,
  }));

  for (const node of stepNodes) {
    graph.setNode(node.id, {
      width: NODE_WIDTH,
      height: estimateNodeHeight(node.data.step),
    });
  }

  // Identify root and leaf step IDs
  const targetIds = new Set(model.edges.map((e) => e.target));
  const sourceIds = new Set(model.edges.map((e) => e.source));
  const rootStepIds = model.steps.filter((s) => !targetIds.has(s.stepId)).map((s) => s.stepId);
  const leafStepIds = model.steps.filter((s) => !sourceIds.has(s.stepId)).map((s) => s.stepId);

  // Special start/end nodes
  const START_ID = "__graph_start__";
  const END_ID = "__graph_end__";
  graph.setNode(START_ID, { width: SPECIAL_NODE_WIDTH, height: SPECIAL_NODE_HEIGHT });
  graph.setNode(END_ID, { width: SPECIAL_NODE_WIDTH, height: SPECIAL_NODE_HEIGHT });

  // Edges: start → roots, leaves → end
  for (const rootId of rootStepIds) {
    graph.setEdge(START_ID, rootId);
  }
  for (const leafId of leafStepIds) {
    graph.setEdge(leafId, END_ID);
  }

  // Normal step edges
  for (const edge of model.edges) {
    graph.setEdge(edge.source, edge.target);
  }

  dagre.layout(graph);

  // Layouted step nodes
  const layoutedStepNodes = stepNodes.map((node) => {
    const positioned = graph.node(node.id);
    const height = estimateNodeHeight(node.data.step);
    return {
      ...node,
      position: {
        x: positioned.x - NODE_WIDTH / 2,
        y: positioned.y - height / 2,
      },
    };
  });

  // Layouted special nodes — align Y to visual midpoint of connected step nodes
  const startPos = graph.node(START_ID);
  const endPos = graph.node(END_ID);

  function computeVisualCenterY(stepIds: string[]) {
    if (stepIds.length === 0) return 0;
    let minTop = Infinity;
    let maxBottom = -Infinity;
    for (const id of stepIds) {
      const pos = graph.node(id);
      const step = model.steps.find((s) => s.stepId === id);
      const h = step ? estimateNodeHeight(step) : 92;
      const top = pos.y - h / 2;
      const bottom = pos.y + h / 2;
      if (top < minTop) minTop = top;
      if (bottom > maxBottom) maxBottom = bottom;
    }
    return (minTop + maxBottom) / 2;
  }

  const rootCenterY = computeVisualCenterY(rootStepIds);
  const leafCenterY = computeVisualCenterY(leafStepIds);

  const specialNodes: SpecialFlowNode[] = [
    {
      id: START_ID,
      type: "special",
      position: { x: startPos.x - SPECIAL_NODE_WIDTH / 2, y: rootCenterY - SPECIAL_NODE_HEIGHT / 2 },
      data: { label: "开始", variant: "start" },
      draggable: false,
    },
    {
      id: END_ID,
      type: "special",
      position: { x: endPos.x - SPECIAL_NODE_WIDTH / 2, y: leafCenterY - SPECIAL_NODE_HEIGHT / 2 },
      data: { label: "结束", variant: "end" },
      draggable: false,
    },
  ];

  // All edges
  const allEdgeDefs = [
    ...model.edges.map((e) => ({ source: e.source, target: e.target })),
    ...rootStepIds.map((id) => ({ source: START_ID, target: id })),
    ...leafStepIds.map((id) => ({ source: id, target: END_ID })),
  ];

  const layoutedEdges: Edge[] = allEdgeDefs.map((edge) => {
    const sourceStep = model.steps.find((step) => step.stepId === edge.source);
    const isRunning = sourceStep?.status === "running";
    const isDone = sourceStep?.status === "completed";
    const isSpecialSource = edge.source === START_ID;
    const isSpecialTarget = edge.target === END_ID;
    const color = isSpecialSource
      ? "#94a3b8"
      : isSpecialTarget && isDone
        ? "#10b981"
        : isDone
          ? "#10b981"
          : isRunning
            ? "#38bdf8"
            : "#94a3b8";

    return {
      id: `${edge.source}->${edge.target}`,
      source: edge.source,
      target: edge.target,
      type: "default",
      animated: isRunning,
      style: {
        stroke: color,
        strokeWidth: isRunning ? 2 : 1.5,
        strokeLinecap: "round" as const,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color,
        width: 12,
        height: 12,
      },
    };
  });

  return {
    nodes: [...specialNodes, ...layoutedStepNodes],
    edges: layoutedEdges,
  };
}

interface WorkflowCollaborationGraphProps {
  model: WorkflowCollaborationModel;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string) => void;
  height?: number | string;
}

export function WorkflowCollaborationGraph({ model, selectedStepId, onSelectStep, height = 760 }: WorkflowCollaborationGraphProps) {
  const { resolvedTheme } = useTheme();

  const nodeTypes = useMemo(() => _nodeTypes, []);
  const { nodes, edges } = useMemo(() => buildGraphLayout(model), [model]);

  const displayNodes = useMemo(
    () => nodes.map((node) => ({ ...node, selected: node.id === selectedStepId })),
    [nodes, selectedStepId]
  );

  if (model.steps.length === 0) {
    return (
      <WorkspaceEmptyState
        icon={CircleDashed}
        title="暂无可展示的协作步骤"
        description="等待当前阶段进入可视化后，这里会展示完整协作图。"
        className="h-80"
      />
    );
  }

  return (
    <div style={{ width: "100%", height }}>
      <ReactFlow
        colorMode={resolvedTheme === "dark" ? "dark" : "light"}
        nodes={displayNodes}
        edges={edges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.12 }}
        onNodeClick={(_, node) => onSelectStep?.(node.id)}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        panOnDrag
        panOnScroll={false}
        zoomOnScroll
        zoomOnPinch
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background color={resolvedTheme === "dark" ? "#334155" : "#cbd5e1"} gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
