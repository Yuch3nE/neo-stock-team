"use client";

import { GitFork, Target } from "lucide-react";
import { WorkflowCollaborationGraph } from "@/components/board/workflow-collaboration-graph";
import { Badge } from "@/components/ui/badge";
import { WorkspaceMetricCard } from "@/components/workspace/workspace-metric-card";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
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
      <WorkspacePanel
        title="当前阶段协作图"
        description="选择一个阶段后，这里会展示对应的协作画布。"
      >
        <div className="min-h-[160px]" />
      </WorkspacePanel>
    );
  }

  return (
    <WorkspacePanel
      title={stage.title}
      description={stage.subtitle}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="text-[10px]">
            {getStageTypeLabel(stage.type)}
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            {stage.stepIds.length} 个步骤
          </Badge>
        </div>
      }
      contentClassName="flex flex-col gap-4 pt-4"
    >
        <div className="grid gap-3 md:grid-cols-3">
          <WorkspaceMetricCard icon={GitFork} label="当前阶段步骤数" value={stage.stepIds.length} />
          <WorkspaceMetricCard icon={Target} label="运行中步骤" value={stage.runningSteps} />
          <WorkspaceMetricCard
            icon={Target}
            label="当前焦点步骤"
            value={<span className="truncate text-sm">{selectedStepId ?? stage.currentStepId ?? "等待调度"}</span>}
          />
        </div>

        <WorkflowCollaborationGraph
          model={model}
          selectedStepId={selectedStepId ?? stage.currentStepId}
          onSelectStep={onSelectStep}
          height={760}
        />
    </WorkspacePanel>
  );
}
