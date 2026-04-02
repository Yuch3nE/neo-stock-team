"use client";

import { useEffect, useMemo, useState } from "react";
import { Sparkles, Waypoints } from "lucide-react";
import { useRunStore } from "@/stores/run-store";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkflowCollaborationGraph } from "@/components/board/workflow-collaboration-graph";
import { WorkflowCollaborationStream } from "@/components/board/workflow-collaboration-stream";
import { buildWorkflowCollaborationModel } from "@/lib/workflow-collaboration";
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

  const runningStepId = useMemo(
    () => model.steps.find((step) => step.status === "running")?.stepId ?? null,
    [model.steps],
  );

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
      <Card className="border-border/60 bg-card/95 shadow-sm">
        <CardHeader className="border-b border-border/50">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Waypoints className="h-4 w-4" />
            <CardTitle className="text-base">Workflow 协作舞台</CardTitle>
          </div>
          <CardDescription>
            用固定角色舞台表达整个 Workflow 的协作关系，比后台式 DAG 更接近实际执行过程。
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <WorkflowCollaborationGraph
            model={model}
            selectedStepId={pinnedStepId ?? runningStepId ?? null}
            onSelectStep={handleSelectStep}
            height={820}
          />
        </CardContent>
      </Card>

      <Card className="border-border/60 bg-card/95 shadow-sm">
        <CardHeader className="border-b border-border/50">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Sparkles className="h-4 w-4" />
            <CardTitle className="text-base">角色协作输出</CardTitle>
          </div>
          <CardDescription>
            按成员、经理和裁判分段查看输出，避免所有内容堆成一整块流式日志。
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <div className="h-[820px]">
            <WorkflowCollaborationStream
              steps={model.steps}
              selectedStepId={pinnedStepId}
              onSelectStep={handleSelectStep}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
