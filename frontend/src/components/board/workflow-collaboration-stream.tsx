"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bot,
  Brain,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Loader2,
  Scale,
  Users,
} from "lucide-react";
import { MarkdownRenderer } from "@/components/reports/markdown-renderer";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import {
  type CollaborationRoleModel,
  type WorkflowCollaborationStepModel,
} from "@/lib/workflow-collaboration";

function getRoleVisual(role: CollaborationRoleModel) {
  if (role.team === "bull") {
    return {
      icon: ArrowUp,
      chip: "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
    };
  }
  if (role.team === "bear") {
    return {
      icon: ArrowDown,
      chip: "border-rose-500/30 bg-rose-500/10 text-rose-400",
    };
  }
  if (role.kind === "manager") {
    return {
      icon: Brain,
      chip: "border-indigo-500/30 bg-indigo-500/10 text-indigo-400",
    };
  }
  if (role.kind === "judge") {
    return {
      icon: Scale,
      chip: "border-amber-500/30 bg-amber-500/10 text-amber-400",
    };
  }
  if (role.kind === "agent") {
    return {
      icon: Bot,
      chip: "border-primary/30 bg-primary/10 text-primary",
    };
  }
  return {
    icon: Users,
    chip: "border-slate-500/30 bg-slate-500/10 text-slate-300",
  };
}

function getStatusBadgeVariant(status: string) {
  if (status === "completed") {
    return "default" as const;
  }
  if (status === "running") {
    return "secondary" as const;
  }
  if (status === "failed") {
    return "destructive" as const;
  }
  return "outline" as const;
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

function getEmptyStateLabel(status: string) {
  switch (status) {
    case "running":
      return "该角色正在生成输出...";
    case "completed":
      return "该角色已完成，但未产生可展示的文本输出";
    case "failed":
      return "该角色执行失败，未生成可展示的文本输出";
    default:
      return "等待该角色输出...";
  }
}

function getCollapsedPreview(role: CollaborationRoleModel) {
  if (!role.content) {
    return getEmptyStateLabel(role.status);
  }

  const normalized = role.content.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return getEmptyStateLabel(role.status);
  }

  if (normalized.length <= 84) {
    return normalized;
  }

  return `${normalized.slice(0, 84)}...`;
}

function StreamSection({ role }: { role: CollaborationRoleModel }) {
  const [collapsed, setCollapsed] = useState(true);
  const { icon: Icon, chip } = getRoleVisual(role);

  return (
    <section
      className={cn(
        "rounded-2xl border border-border/60 bg-background/80 transition-all",
        role.isStreaming && "border-primary/50 bg-primary/5 shadow-[0_0_0_1px_rgba(59,130,246,0.25)]",
      )}
    >
      <button
        type="button"
        aria-expanded={!collapsed}
        aria-label={collapsed ? "展开输出" : "收起输出"}
        onClick={() => setCollapsed((value) => !value)}
        className="flex w-full items-center justify-between gap-3 border-b border-border/50 px-4 py-3 text-left transition-colors hover:bg-muted/10"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border", chip)}>
            {role.isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Icon className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{role.title}</div>
            <div className="truncate text-xs text-muted-foreground">
              {role.subtitle}
              <span className="ml-2 text-[11px]">
                {collapsed ? "点击展开查看输出" : "点击收起输出"}
              </span>
            </div>
            {collapsed && (
              <div className="mt-1 truncate text-xs text-muted-foreground/90">
                {getCollapsedPreview(role)}
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant={getStatusBadgeVariant(role.status)} className="text-[10px]">
            {getStatusLabel(role.status)}
          </Badge>
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-border/60 bg-background/70 text-muted-foreground">
            {collapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </div>
        </div>
      </button>
      {!collapsed && (
        <div className="px-4 py-4">
          {role.content ? (
            <MarkdownRenderer content={role.content} className="text-xs leading-6" />
          ) : (
            <div className="rounded-xl border border-dashed border-border/60 bg-muted/10 px-3 py-6 text-center text-xs text-muted-foreground">
              {getEmptyStateLabel(role.status)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function StepStreamCard({
  step,
  selected,
  onSelectStep,
}: {
  step: WorkflowCollaborationStepModel;
  selected: boolean;
  onSelectStep?: (stepId: string) => void;
}) {
  const visibleRoles = step.roles.filter((role) => role.content || role.status !== "pending");
  const roles = visibleRoles.length > 0 ? visibleRoles : step.roles;

  return (
    <div
      className={cn(
        "rounded-[24px] border bg-card/95 shadow-sm transition-colors",
        selected ? "border-primary/40" : "border-border/60",
      )}
    >
      <button
        type="button"
        onClick={() => onSelectStep?.(step.stepId)}
        className="flex w-full items-start justify-between gap-3 border-b border-border/50 px-5 py-4 text-left"
      >
        <div className="min-w-0">
          <div className="font-mono text-[10px] uppercase tracking-[0.24em] text-muted-foreground">
            {step.stepId}
          </div>
          <div className="mt-2 truncate text-base font-semibold">{step.title}</div>
          <div className="mt-1 text-xs text-muted-foreground">
            {step.currentPhase ? `当前阶段：${step.currentPhase}` : step.subtitle}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="outline" className="text-[10px]">
            {step.workMode}
          </Badge>
          <Badge variant={getStatusBadgeVariant(step.status)} className="text-[10px]">
            {getStatusLabel(step.status)}
          </Badge>
        </div>
      </button>

      <div className="space-y-3 px-4 py-4">
        {roles.map((role) => (
          <StreamSection key={role.key} role={role} />
        ))}
      </div>
    </div>
  );
}

interface WorkflowCollaborationStreamProps {
  steps: WorkflowCollaborationStepModel[];
  selectedStepId?: string | null;
  visibleStepIds?: string[] | null;
  onSelectStep?: (stepId: string) => void;
}

export function WorkflowCollaborationStream({
  steps,
  selectedStepId,
  visibleStepIds,
  onSelectStep,
}: WorkflowCollaborationStreamProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  const displaySteps = useMemo(() => {
    if (selectedStepId) {
      return steps.filter((step) => step.stepId === selectedStepId);
    }
    if (visibleStepIds?.length) {
      const visibleSet = new Set(visibleStepIds);
      return steps
        .filter((step) => visibleSet.has(step.stepId))
        .sort((left, right) => right.outputUpdatedAtSeq - left.outputUpdatedAtSeq);
    }
    return [...steps].sort((left, right) => right.outputUpdatedAtSeq - left.outputUpdatedAtSeq);
  }, [selectedStepId, steps, visibleStepIds]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [displaySteps]);

  return (
    <ScrollArea className="h-full rounded-[24px] border border-border/60 bg-card/95">
      <div className="space-y-4 p-4">
        {displaySteps.length === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-border/70 bg-muted/20 text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <CircleDashed className="h-4 w-4" />
              等待协作输出
            </div>
          </div>
        ) : (
          displaySteps.map((step) => (
            <StepStreamCard
              key={step.stepId}
              step={step}
              selected={step.stepId === selectedStepId}
              onSelectStep={onSelectStep}
            />
          ))
        )}
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  );
}
