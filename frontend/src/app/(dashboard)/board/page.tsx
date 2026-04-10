"use client";

import { useEffect, useMemo, useState } from "react";
import { Play } from "lucide-react";

import { RunProgressBanner } from "@/components/board/run-progress-banner";
import { WorkflowCollaborationWorkbench } from "@/components/board/workflow-collaboration-workbench";
import { WorkflowSelector } from "@/components/workspace/workflow-selector";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgents } from "@/hooks/use-agents";
import { useDepartments } from "@/hooks/use-departments";
import { useRun, useRunSteps, useStartRun } from "@/hooks/use-runs";
import { useSSE } from "@/hooks/use-sse";
import { useWorkflows } from "@/hooks/use-workflows";
import { useRunStore } from "@/stores/run-store";
import { toast } from "sonner";
import type { WorkflowResponse } from "@/types/api";

export default function BoardPage() {
  const { data: workflows, isLoading: workflowsLoading } = useWorkflows();
  const { data: departments } = useDepartments();
  const { data: agents } = useAgents();

  const [selectedWorkflow, setSelectedWorkflow] = useState<WorkflowResponse | null>(null);
  const [userInput, setUserInput] = useState("");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);

  const { data: runDetail } = useRun(activeRunId ?? "");
  const { data: runSteps } = useRunSteps(activeRunId ?? "");
  const startRunMutation = useStartRun(selectedWorkflow?.id ?? "");

  const storeStartRun = useRunStore((s) => s.startRun);
  const clearRun = useRunStore((s) => s.clearRun);
  const liveRunStatus = useRunStore((s) => s.runStatus);
  const liveStepStatuses = useRunStore((s) => s.stepStatuses);

  useEffect(() => {
    clearRun();
    return () => {
      clearRun();
    };
  }, [clearRun]);

  useEffect(() => {
    if (!selectedWorkflow && workflows && workflows.length > 0) {
      setSelectedWorkflow(workflows[0]);
    }
  }, [workflows, selectedWorkflow]);

  useEffect(() => {
    if (!runDetail?.workflow_id || !workflows?.length) {
      return;
    }
    const matchedWorkflow = workflows.find((workflow) => workflow.id === runDetail.workflow_id);
    if (matchedWorkflow && matchedWorkflow.id !== selectedWorkflow?.id) {
      setSelectedWorkflow(matchedWorkflow);
    }
  }, [runDetail?.workflow_id, selectedWorkflow?.id, workflows]);

  useSSE({
    runId: activeRunId ?? "",
    enabled: Boolean(activeRunId),
  });

  const selectedDepartmentIds = useMemo(
    () =>
      Array.from(
        new Set(
          (selectedWorkflow?.steps ?? []).map((step) => step.department).filter((departmentId): departmentId is string => Boolean(departmentId))
        )
      ),
    [selectedWorkflow]
  );

  const mergedStepStatuses = useMemo(() => {
    const statusMap = Object.fromEntries((selectedWorkflow?.steps ?? []).map((step) => [step.id, "pending"]));
    for (const step of runSteps ?? []) {
      statusMap[step.step_id] = step.status;
    }
    for (const [stepId, status] of Object.entries(liveStepStatuses)) {
      statusMap[stepId] = status;
    }
    return statusMap;
  }, [selectedWorkflow, runSteps, liveStepStatuses]);

  const stepStatusSummary = useMemo(() => {
    const summary = {
      total: selectedWorkflow?.steps.length ?? 0,
      completed: 0,
      failed: 0,
      running: 0,
      pending: 0,
    };

    for (const stepId of selectedWorkflow?.steps.map((step) => step.id) ?? []) {
      const status = mergedStepStatuses[stepId] ?? "pending";
      if (status === "completed") {
        summary.completed += 1;
      } else if (status === "failed") {
        summary.failed += 1;
      } else if (status === "running") {
        summary.running += 1;
      } else {
        summary.pending += 1;
      }
    }

    return summary;
  }, [mergedStepStatuses, selectedWorkflow]);

  const isRunExecuting = runDetail?.status === "pending" || runDetail?.status === "running";

  const handleStartRun = async () => {
    if (!selectedWorkflow) {
      toast.error("请先选择一个流程");
      return;
    }

    try {
      const result = await startRunMutation.mutateAsync({
        user_input: userInput || undefined,
      });
      storeStartRun(result.workflow_run_id);
      setActiveRunId(result.workflow_run_id);
      setUserInput("");
      toast.success("已在实时看板中启动流程");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "启动流程失败";
      toast.error(message);
    }
  };

  return (
    <WorkspaceShell
      badge="实时工作台"
      title="实时看板"
      description="选择流程，直接从这里发起一次任务，实时查看阶段进度、协作过程和角色输出。"
      meta={
        selectedWorkflow ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">{selectedWorkflow.name}</Badge>
            <span>{selectedWorkflow.steps.length} 个步骤</span>
            <span>·</span>
            <span>{selectedDepartmentIds.length} 个部门</span>
          </div>
        ) : null
      }
    >
      <div className="flex flex-col gap-4">
        {/* 控制栏：流程选择 + 输入 + 启动 + 运行进度，一行搞定 */}
        <div className="flex flex-wrap items-end gap-4 rounded-2xl border border-border/60 bg-card/95 px-5 py-4 shadow-sm">
          {workflowsLoading ? (
            <>
              <Skeleton className="h-10 w-48" />
              <Skeleton className="h-10 flex-1" />
              <Skeleton className="h-10 w-28" />
            </>
          ) : (
            <>
              <div className="flex shrink-0 flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">选择流程</span>
                <WorkflowSelector
                  workflows={workflows ?? []}
                  value={selectedWorkflow}
                  onChange={setSelectedWorkflow}
                  disabled={isRunExecuting || workflowsLoading}
                />
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className="text-xs font-medium text-muted-foreground">运行输入</span>
                <Input
                  placeholder="例如：分析贵州茅台，重点关注近期资金流与风险点"
                  value={userInput}
                  onChange={(event) => setUserInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !startRunMutation.isPending) {
                      void handleStartRun();
                    }
                  }}
                  disabled={!selectedWorkflow || startRunMutation.isPending || isRunExecuting}
                />
              </div>

              <Button
                onClick={() => void handleStartRun()}
                disabled={!selectedWorkflow || workflowsLoading || startRunMutation.isPending || isRunExecuting}
              >
                <Play data-icon="inline-start" />
                {startRunMutation.isPending ? "启动中..." : isRunExecuting ? "流程运行中" : "启动流程"}
              </Button>
            </>
          )}
        </div>

        {/* 运行进度条（仅运行时显示） */}
        <RunProgressBanner
          runId={activeRunId}
          workflowName={selectedWorkflow?.name}
          status={liveRunStatus ?? runDetail?.status ?? null}
          currentStepId={runDetail?.current_step_id}
          startedAt={runDetail?.started_at}
          totalSteps={stepStatusSummary.total}
          completedSteps={stepStatusSummary.completed}
          runningSteps={stepStatusSummary.running}
          failedSteps={stepStatusSummary.failed}
          pendingSteps={stepStatusSummary.pending}
        />

        {/* 协作工作台 */}
        {selectedWorkflow ? (
          <WorkflowCollaborationWorkbench
            steps={selectedWorkflow.steps}
            departments={departments ?? []}
            agents={agents ?? []}
            collectorId={selectedWorkflow.collector_id}
            stepStatuses={mergedStepStatuses}
            stepRuns={runSteps}
          />
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
