"use client";

import { useMemo } from "react";
import dagre from "@dagrejs/dagre";
import { Background, Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps, type NodeTypes } from "@xyflow/react";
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

const nodeTypes: NodeTypes = {
  "workflow-step": WorkflowStepNode,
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
    nodesep: 28,
    ranksep: 56,
    marginx: 16,
    marginy: 16,
  });

  const nodes: WorkflowCollaborationNode[] = model.steps.map((step) => ({
    id: step.stepId,
    type: "workflow-step",
    position: { x: 0, y: 0 },
    data: { step },
    draggable: false,
  }));

  for (const node of nodes) {
    graph.setNode(node.id, {
      width: NODE_WIDTH,
      height: estimateNodeHeight(node.data.step),
    });
  }

  for (const edge of model.edges) {
    graph.setEdge(edge.source, edge.target);
  }

  dagre.layout(graph);

  const layoutedNodes = nodes.map((node) => {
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

  const layoutedEdges: Edge[] = model.edges.map((edge) => {
    const sourceStep = model.steps.find((step) => step.stepId === edge.source);
    const isRunning = sourceStep?.status === "running";
    const isDone = sourceStep?.status === "completed";
    const color = isDone ? "#10b981" : isRunning ? "#38bdf8" : "#94a3b8";

    return {
      id: `${edge.source}->${edge.target}`,
      source: edge.source,
      target: edge.target,
      type: "smoothstep",
      animated: isRunning,
      style: {
        stroke: color,
        strokeWidth: isRunning ? 2 : 1.5,
        strokeLinecap: "round" as const,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color,
        width: 14,
        height: 14,
      },
    };
  });

  return {
    nodes: layoutedNodes,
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

  const { nodes, edges } = useMemo(() => buildGraphLayout(model), [model]);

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
        nodes={nodes.map((node) => ({
          ...node,
          selected: node.id === selectedStepId,
        }))}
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
        zoomOnScroll={false}
        zoomOnPinch={false}
        zoomOnDoubleClick={false}
        proOptions={{ hideAttribution: true }}
      >
        <Background color={resolvedTheme === "dark" ? "#334155" : "#cbd5e1"} gap={20} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
