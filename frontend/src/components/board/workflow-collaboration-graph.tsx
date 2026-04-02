"use client";

import { useMemo } from "react";
import dagre from "@dagrejs/dagre";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useTheme } from "next-themes";
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Brain,
  CircleDashed,
  Scale,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  type CollaborationRoleModel,
  type WorkflowCollaborationModel,
  type WorkflowCollaborationStepModel,
} from "@/lib/workflow-collaboration";

const NODE_WIDTH = 360;

type WorkflowCollaborationNode = Node<
  {
    step: WorkflowCollaborationStepModel;
  },
  "workflow-step"
>;

function getStepStatusTokens(status: string) {
  switch (status) {
    case "running":
      return {
        border: "border-sky-500/50",
        ring: "ring-sky-500/20",
        badge: "secondary" as const,
        dot: "bg-sky-500",
      };
    case "completed":
      return {
        border: "border-emerald-500/40",
        ring: "ring-emerald-500/15",
        badge: "default" as const,
        dot: "bg-emerald-500",
      };
    case "failed":
      return {
        border: "border-destructive/50",
        ring: "ring-destructive/15",
        badge: "destructive" as const,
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

function getRoleTokens(role: CollaborationRoleModel) {
  if (role.team === "bull") {
    return {
      icon: ArrowUp,
      chipClassName:
        "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
      cardClassName:
        "border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-50",
    };
  }

  if (role.team === "bear") {
    return {
      icon: ArrowDown,
      chipClassName:
        "border-rose-500/30 bg-rose-500/10 text-rose-400",
      cardClassName:
        "border-rose-500/20 bg-rose-500/[0.06] text-rose-50",
    };
  }

  if (role.kind === "manager") {
    return {
      icon: Brain,
      chipClassName:
        "border-indigo-500/30 bg-indigo-500/10 text-indigo-400",
      cardClassName:
        "border-indigo-500/20 bg-indigo-500/[0.06] text-indigo-50",
    };
  }

  if (role.kind === "judge") {
    return {
      icon: Scale,
      chipClassName:
        "border-amber-500/30 bg-amber-500/10 text-amber-400",
      cardClassName:
        "border-amber-500/20 bg-amber-500/[0.06] text-amber-50",
    };
  }

  if (role.kind === "agent") {
    return {
      icon: Bot,
      chipClassName:
        "border-primary/30 bg-primary/10 text-primary",
      cardClassName:
        "border-primary/20 bg-primary/[0.06] text-foreground",
    };
  }

  return {
    icon: Users,
    chipClassName:
      "border-slate-500/30 bg-slate-500/10 text-slate-300",
    cardClassName:
      "border-border/60 bg-background/70 text-foreground",
  };
}

function getRoleStatusLabel(status: string) {
  switch (status) {
    case "running":
      return "处理中";
    case "completed":
      return "完成";
    case "failed":
      return "失败";
    default:
      return "等待";
  }
}

function RoleCard({
  role,
  compact = false,
}: {
  role: CollaborationRoleModel;
  compact?: boolean;
}) {
  const { icon: Icon, chipClassName, cardClassName } = getRoleTokens(role);
  const isActive = role.isStreaming || role.status === "running";

  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-3 transition-all",
        compact ? "min-h-[96px]" : "min-h-[112px]",
        cardClassName,
        isActive && "shadow-[0_0_0_1px_rgba(56,189,248,0.35)]",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border bg-background/70",
              chipClassName,
            )}
          >
            <Icon className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{role.title}</div>
            <div className="truncate text-[11px] text-muted-foreground">
              {role.subtitle}
            </div>
          </div>
        </div>
        <Badge variant={isActive ? "secondary" : "outline"} className="text-[10px]">
          {getRoleStatusLabel(role.status)}
        </Badge>
      </div>
    </div>
  );
}

function WorkflowStepNode({
  data,
  selected,
}: NodeProps<WorkflowCollaborationNode>) {
  const step = data.step;
  const tokens = getStepStatusTokens(step.status);
  const memberRoles = step.roles.filter((role) => role.kind === "member");
  const agentRoles = step.roles.filter((role) => role.kind === "agent");
  const judgeRoles = step.roles.filter((role) => role.kind === "judge");
  const managerRoles = step.roles.filter((role) => role.kind === "manager");

  return (
    <div
      className={cn(
        "rounded-[26px] border bg-card/95 p-4 text-card-foreground shadow-lg ring-1",
        tokens.border,
        selected ? "ring-primary/35" : tokens.ring,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className={cn("h-2.5 w-2.5 rounded-full", tokens.dot)} />
            <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
              Step
            </span>
          </div>
          <div className="mt-2 truncate text-lg font-semibold">{step.title}</div>
          <div className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
            {step.subtitle}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge variant={tokens.badge} className="text-[10px]">
            {getStatusLabel(step.status)}
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            {step.workMode}
          </Badge>
        </div>
      </div>

      {step.currentPhase && (
        <div className="mt-3 rounded-xl border border-border/60 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
          当前阶段：{step.currentPhase}
        </div>
      )}

      <div className="mt-4 space-y-3">
        {step.workMode === "debate" ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              {memberRoles.map((role) => (
                <RoleCard key={role.key} role={role} compact />
              ))}
            </div>
            {judgeRoles.map((role) => (
              <RoleCard key={role.key} role={role} />
            ))}
            {managerRoles.map((role) => (
              <RoleCard key={role.key} role={role} />
            ))}
          </>
        ) : (
          <>
            {!!memberRoles.length && (
              <div
                className={cn(
                  "grid gap-3",
                  memberRoles.length > 1 ? "grid-cols-2" : "grid-cols-1",
                )}
              >
                {memberRoles.map((role) => (
                  <RoleCard key={role.key} role={role} compact />
                ))}
              </div>
            )}
            {agentRoles.map((role) => (
              <RoleCard key={role.key} role={role} />
            ))}
            {judgeRoles.map((role) => (
              <RoleCard key={role.key} role={role} />
            ))}
            {managerRoles.map((role) => (
              <RoleCard key={role.key} role={role} />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

const nodeTypes: NodeTypes = {
  "workflow-step": WorkflowStepNode,
};

function estimateNodeHeight(step: WorkflowCollaborationStepModel) {
  const baseHeight = 176;
  const memberRows = step.workMode === "debate"
    ? 1
    : Math.max(1, Math.ceil(step.roles.filter((role) => role.kind === "member").length / 2));
  const extraRows =
    step.roles.filter((role) => role.kind !== "member").length +
    (step.currentPhase ? 1 : 0);

  return baseHeight + memberRows * 96 + extraRows * 84;
}

function buildGraphLayout(model: WorkflowCollaborationModel) {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: "LR",
    nodesep: 40,
    ranksep: 120,
    marginx: 20,
    marginy: 20,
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
    const color =
      sourceStep?.status === "completed"
        ? "#10b981"
        : sourceStep?.status === "running"
          ? "#38bdf8"
          : "#64748b";

    return {
      id: `${edge.source}->${edge.target}`,
      source: edge.source,
      target: edge.target,
      type: "smoothstep",
      animated: sourceStep?.status === "running",
      style: {
        stroke: color,
        strokeWidth: sourceStep?.status === "running" ? 2.5 : 2,
      },
      markerEnd: {
        type: MarkerType.ArrowClosed,
        color,
        width: 18,
        height: 18,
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

export function WorkflowCollaborationGraph({
  model,
  selectedStepId,
  onSelectStep,
  height = 760,
}: WorkflowCollaborationGraphProps) {
  const { resolvedTheme } = useTheme();

  const { nodes, edges } = useMemo(() => buildGraphLayout(model), [model]);

  if (model.steps.length === 0) {
    return (
      <div className="flex h-80 items-center justify-center rounded-2xl border border-dashed border-border/70 bg-muted/20 text-sm text-muted-foreground">
        <div className="flex items-center gap-2">
          <CircleDashed className="h-4 w-4" />
          暂无可展示的协作步骤
        </div>
      </div>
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
        fitViewOptions={{ padding: 0.16 }}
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
