"use client";

import { Layers3, Sparkles, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { WorkflowStageModel } from "@/lib/workflow-stage-model";

interface WorkflowStageOverviewProps {
  stages: WorkflowStageModel[];
  activeStageId?: string | null;
  onSelectStage?: (stageId: string) => void;
}

function getStageStatusTokens(status: string) {
  switch (status) {
    case "running":
      return {
        border: "border-sky-500/40 bg-sky-500/[0.06]",
        badge: "secondary" as const,
      };
    case "completed":
      return {
        border: "border-emerald-500/40 bg-emerald-500/[0.06]",
        badge: "default" as const,
      };
    case "failed":
      return {
        border: "border-destructive/40 bg-destructive/[0.06]",
        badge: "destructive" as const,
      };
    default:
      return {
        border: "border-border/60 bg-background/70",
        badge: "outline" as const,
      };
  }
}

function getStageStatusLabel(status: string) {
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

export function WorkflowStageOverview({
  stages,
  activeStageId,
  onSelectStage,
}: WorkflowStageOverviewProps) {
  if (stages.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 px-4 py-8 text-center text-sm text-muted-foreground">
        当前 Workflow 暂无可聚合的阶段
      </div>
    );
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-1">
      {stages.map((stage) => {
        const tokens = getStageStatusTokens(stage.status);
        const active = stage.id === activeStageId;

        return (
          <button
            key={stage.id}
            type="button"
            onClick={() => onSelectStage?.(stage.id)}
            className={cn(
              "min-w-[240px] rounded-2xl border px-4 py-4 text-left transition-all",
              tokens.border,
              active && "border-primary/50 bg-primary/[0.08] shadow-[0_0_0_1px_rgba(59,130,246,0.22)]",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{stage.title}</div>
                <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {stage.subtitle}
                </div>
              </div>
              <Badge variant={tokens.badge} className="text-[10px]">
                {getStageStatusLabel(stage.status)}
              </Badge>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
              <div className="rounded-xl border border-border/60 bg-background/60 px-2 py-2">
                <div className="flex items-center gap-1">
                  <Layers3 className="h-3.5 w-3.5" />
                  <span>步骤</span>
                </div>
                <div className="mt-1 font-semibold text-foreground">{stage.stepIds.length}</div>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/60 px-2 py-2">
                <div className="flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>运行中</span>
                </div>
                <div className="mt-1 font-semibold text-foreground">{stage.runningSteps}</div>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/60 px-2 py-2">
                <div className="flex items-center gap-1">
                  <Target className="h-3.5 w-3.5" />
                  <span>完成</span>
                </div>
                <div className="mt-1 font-semibold text-foreground">{stage.completedSteps}</div>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
