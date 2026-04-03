"use client";

import { Layers3, Sparkles, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { WorkspaceEmptyState } from "@/components/workspace/workspace-empty-state";
import { cn } from "@/lib/utils";
import { getWorkspaceStatusMeta } from "@/lib/workspace-status";
import type { WorkflowStageModel } from "@/lib/workflow-stage-model";

interface WorkflowStageOverviewProps {
  stages: WorkflowStageModel[];
  activeStageId?: string | null;
  onSelectStage?: (stageId: string) => void;
}

export function WorkflowStageOverview({
  stages,
  activeStageId,
  onSelectStage,
}: WorkflowStageOverviewProps) {
  if (stages.length === 0) {
    return (
      <WorkspaceEmptyState
        icon={Layers3}
        title="当前 Workflow 暂无可聚合的阶段"
        description="等待更多可视化数据后，这里会展示按依赖层聚合的阶段摘要。"
        className="min-h-[180px]"
      />
    );
  }

  return (
    <div className="flex gap-3 overflow-x-auto pb-1">
      {stages.map((stage) => {
        const statusMeta = getWorkspaceStatusMeta(stage.status);
        const active = stage.id === activeStageId;

        return (
          <button
            key={stage.id}
            type="button"
            onClick={() => onSelectStage?.(stage.id)}
            className={cn(
              "min-w-[240px] rounded-2xl border px-4 py-4 text-left transition-all",
              statusMeta.panelClassName,
              active && "border-primary/50 bg-primary/10 ring-1 ring-primary/20",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{stage.title}</div>
                <div className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {stage.subtitle}
                </div>
              </div>
              <Badge variant={statusMeta.badgeVariant} className="text-[10px]">
                {statusMeta.label}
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
