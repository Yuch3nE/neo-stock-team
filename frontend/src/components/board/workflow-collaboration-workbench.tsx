"use client";

import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { useRunStore } from "@/stores/run-store";
import { WorkflowStageCanvas } from "@/components/board/workflow-stage-canvas";
import { WorkflowCollaborationStream } from "@/components/board/workflow-collaboration-stream";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { buildWorkflowCollaborationModel } from "@/lib/workflow-collaboration";
import type { AgentResponse, DepartmentResponse, StepConfig, StepRunResponse } from "@/types/api";

interface WorkflowCollaborationWorkbenchProps {
  steps: StepConfig[];
  departments: DepartmentResponse[];
  agents: AgentResponse[];
  collectorId?: string | null;
  stepStatuses: Record<string, string>;
  stepRuns?: StepRunResponse[];
}

export function WorkflowCollaborationWorkbench({ steps, departments, agents, collectorId, stepStatuses, stepRuns }: WorkflowCollaborationWorkbenchProps) {
  const events = useRunStore((state) => state.events);
  const [pinnedStepId, setPinnedStepId] = useState<string | null>(null);

  const model = useMemo(
    () =>
      buildWorkflowCollaborationModel({
        steps,
        departments,
        agents,
        collectorId,
        stepStatuses,
        stepRuns,
        events,
      }),
    [agents, collectorId, departments, events, stepRuns, stepStatuses, steps]
  );

  const runningStepId = useMemo(() => model.steps.find((step) => step.status === "running")?.stepId ?? null, [model.steps]);

  useEffect(() => {
    if (pinnedStepId && !model.steps.some((step) => step.stepId === pinnedStepId)) {
      setPinnedStepId(null);
    }
  }, [model.steps, pinnedStepId]);

  const handleSelectStep = (stepId: string) => {
    setPinnedStepId((previous) => (previous === stepId ? null : stepId));
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(420px,0.8fr)]">
      <WorkflowStageCanvas
        model={model}
        selectedStepId={pinnedStepId ?? runningStepId ?? null}
        onSelectStep={handleSelectStep}
      />

      <WorkspacePanel
        title="角色协作输出"
        description="查看各步骤的角色输出流，点击 DAG 节点可聚焦对应步骤。"
        action={
          <div className="flex items-center gap-2 text-muted-foreground">
            <Sparkles className="h-4 w-4" />
          </div>
        }
      >
        <div className="h-[680px]">
          <WorkflowCollaborationStream
            steps={model.steps}
            selectedStepId={pinnedStepId}
            visibleStepIds={null}
            onSelectStep={handleSelectStep}
          />
        </div>
      </WorkspacePanel>
    </div>
  );
}
