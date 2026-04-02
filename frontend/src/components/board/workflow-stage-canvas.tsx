"use client";

import { GitFork, Target } from "lucide-react";
import { WorkflowCollaborationGraph } from "@/components/board/workflow-collaboration-graph";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { WorkflowCollaborationModel } from "@/lib/workflow-collaboration";
import type { WorkflowStageModel } from "@/lib/workflow-stage-model";

interface WorkflowStageCanvasProps {
  stage: WorkflowStageModel | null;
  model: WorkflowCollaborationModel;
  selectedStepId?: string | null;
  onSelectStep?: (stepId: string) => void;
}

function getStageTypeLabel(type: WorkflowStageModel["type"]) {
  switch (type) {
    case "debate":
      return "辩论型";
    case "decision":
      return "收口型";
    case "single":
      return "单点型";
    case "parallel":
      return "并行型";
    default:
      return "协作型";
  }
}

export function WorkflowStageCanvas({
  stage,
  model,
  selectedStepId,
  onSelectStep,
}: WorkflowStageCanvasProps) {
  if (!stage) {
    return (
      <Card className="border-border/60 bg-card/95 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">当前阶段协作图</CardTitle>
          <CardDescription>选择一个阶段后，这里会展示对应的协作画布。</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="border-border/60 bg-card/95 shadow-sm">
      <CardHeader className="border-b border-border/50">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">{stage.title}</CardTitle>
            <CardDescription className="mt-1">{stage.subtitle}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="text-[10px]">
              {getStageTypeLabel(stage.type)}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              {stage.stepIds.length} 个步骤
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <GitFork className="h-3.5 w-3.5" />
              <span>当前阶段步骤数</span>
            </div>
            <div className="mt-2 text-xl font-semibold">{stage.stepIds.length}</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Target className="h-3.5 w-3.5" />
              <span>运行中步骤</span>
            </div>
            <div className="mt-2 text-xl font-semibold">{stage.runningSteps}</div>
          </div>
          <div className="rounded-xl border border-border/60 bg-background/70 px-4 py-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Target className="h-3.5 w-3.5" />
              <span>当前焦点步骤</span>
            </div>
            <div className="mt-2 truncate text-sm font-semibold text-foreground">
              {selectedStepId ?? stage.currentStepId ?? "等待调度"}
            </div>
          </div>
        </div>

        <WorkflowCollaborationGraph
          model={model}
          selectedStepId={selectedStepId ?? stage.currentStepId}
          onSelectStep={onSelectStep}
          height={760}
        />
      </CardContent>
    </Card>
  );
}
