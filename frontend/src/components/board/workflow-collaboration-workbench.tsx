"use client";

import { useEffect, useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import { useRunStore } from "@/stores/run-store";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkflowStageCanvas } from "@/components/board/workflow-stage-canvas";
import { WorkflowStageOverview } from "@/components/board/workflow-stage-overview";
import { WorkflowCollaborationStream } from "@/components/board/workflow-collaboration-stream";
import { buildWorkflowCollaborationModel } from "@/lib/workflow-collaboration";
import { buildWorkflowStageModel, filterWorkflowCollaborationModel } from "@/lib/workflow-stage-model";
import type {
  AgentResponse,
  DepartmentResponse,
  StepConfig,
  StepRunResponse,
} from "@/types/api";

interface WorkflowCollaborationWorkbenchProps {
  steps: StepConfig[];
  departments: DepartmentResponse[];
  agents: AgentResponse[];
  stepStatuses: Record<string, string>;
  stepRuns?: StepRunResponse[];
}

export function WorkflowCollaborationWorkbench({
  steps,
  departments,
  agents,
  stepStatuses,
  stepRuns,
}: WorkflowCollaborationWorkbenchProps) {
  const events = useRunStore((state) => state.events);
  const [pinnedStepId, setPinnedStepId] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);

  const model = useMemo(
    () =>
      buildWorkflowCollaborationModel({
        steps,
        departments,
        agents,
        stepStatuses,
        stepRuns,
        events,
      }),
    [agents, departments, events, stepRuns, stepStatuses, steps],
  );

  const stageCollection = useMemo(() => buildWorkflowStageModel(model), [model]);
  const runningStepId = useMemo(() => model.steps.find((step) => step.status === "running")?.stepId ?? null, [model.steps]);
  const runningStageId = useMemo(
    () => stageCollection.stages.find((stage) => stage.status === "running")?.id ?? null,
    [stageCollection.stages],
  );
  const latestStageId = useMemo(
    () =>
      [...stageCollection.stages]
        .sort((left, right) => right.outputUpdatedAtSeq - left.outputUpdatedAtSeq)[0]?.id ?? null,
    [stageCollection.stages],
  );
  const activeStage = useMemo(() => {
    if (selectedStageId) {
      return stageCollection.stages.find((stage) => stage.id === selectedStageId) ?? null;
    }
    if (pinnedStepId) {
      const stageId = stageCollection.stepToStageId[pinnedStepId];
      if (stageId) {
        return stageCollection.stages.find((stage) => stage.id === stageId) ?? null;
      }
    }
    if (runningStageId) {
      return stageCollection.stages.find((stage) => stage.id === runningStageId) ?? null;
    }
    if (latestStageId) {
      return stageCollection.stages.find((stage) => stage.id === latestStageId) ?? null;
    }
    return stageCollection.stages[0] ?? null;
  }, [latestStageId, pinnedStepId, runningStageId, selectedStageId, stageCollection.stepToStageId, stageCollection.stages]);
  const activeStageModel = useMemo(
    () => filterWorkflowCollaborationModel(model, activeStage?.stepIds ?? []),
    [activeStage?.stepIds, model],
  );
  const activeStepId = useMemo(() => {
    if (pinnedStepId && activeStage?.stepIds.includes(pinnedStepId)) {
      return pinnedStepId;
    }
    if (activeStage?.currentStepId) {
      return activeStage.currentStepId;
    }
    return activeStage?.steps.find((step) => step.status === "running")?.stepId ?? null;
  }, [activeStage, pinnedStepId]);

  useEffect(() => {
    if (pinnedStepId && !model.steps.some((step) => step.stepId === pinnedStepId)) {
      setPinnedStepId(null);
    }
  }, [model.steps, pinnedStepId]);
  useEffect(() => {
    if (selectedStageId && !stageCollection.stages.some((stage) => stage.id === selectedStageId)) {
      setSelectedStageId(null);
    }
  }, [selectedStageId, stageCollection.stages]);
  useEffect(() => {
    if (pinnedStepId && activeStage && !activeStage.stepIds.includes(pinnedStepId)) {
      setPinnedStepId(null);
    }
  }, [activeStage, pinnedStepId]);

  const handleSelectStep = (stepId: string) => {
    const stageId = stageCollection.stepToStageId[stepId];
    if (stageId) {
      setSelectedStageId(stageId);
    }
    setPinnedStepId((previous) => (previous === stepId ? null : stepId));
  };

  return (
    <div className="space-y-4">
      <Card className="border-border/60 bg-card/95 shadow-sm">
        <CardHeader className="border-b border-border/50">
          <CardTitle className="text-base">阶段总览</CardTitle>
          <CardDescription>
            超长 Workflow 先按依赖层聚成阶段，先看全局推进，再深入当前阶段的协作细节。
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <WorkflowStageOverview
            stages={stageCollection.stages}
            activeStageId={activeStage?.id ?? null}
            onSelectStage={setSelectedStageId}
          />
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(420px,0.8fr)]">
        <WorkflowStageCanvas
          stage={activeStage}
          model={activeStageModel}
          selectedStepId={activeStepId ?? runningStepId ?? null}
          onSelectStep={handleSelectStep}
        />

      <Card className="border-border/60 bg-card/95 shadow-sm">
        <CardHeader className="border-b border-border/50">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Sparkles className="h-4 w-4" />
            <CardTitle className="text-base">当前阶段角色协作输出</CardTitle>
          </div>
          <CardDescription>
            右侧只展示当前阶段的角色输出，避免超长 Workflow 把所有历史内容堆在同一列里。
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="h-[820px]">
            <WorkflowCollaborationStream
              steps={model.steps}
              selectedStepId={pinnedStepId}
              visibleStepIds={activeStage?.stepIds ?? null}
              onSelectStep={handleSelectStep}
            />
          </div>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
