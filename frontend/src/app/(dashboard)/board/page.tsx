"use client";

import { useEffect, useMemo, useState } from "react";
import { GitFork, Layers3, Play, Sparkles, Target } from "lucide-react";

import { RunProgressBanner } from "@/components/board/run-progress-banner";
import { WorkflowCollaborationWorkbench } from "@/components/board/workflow-collaboration-workbench";
import { WorkflowSelector } from "@/components/workspace/workflow-selector";
import { WorkspaceEmptyState } from "@/components/workspace/workspace-empty-state";
import { WorkspaceMetricCard } from "@/components/workspace/workspace-metric-card";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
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
          (selectedWorkflow?.steps ?? [])
            .map((step) => step.department)
            .filter((departmentId): departmentId is string => Boolean(departmentId)),
        ),
      ),
    [selectedWorkflow],
  );

  const mergedStepStatuses = useMemo(() => {
    const statusMap = Object.fromEntries(
      (selectedWorkflow?.steps ?? []).map((step) => [step.id, "pending"]),
    );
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

  const workflowDescription =
    selectedWorkflow?.description?.trim() ||
    "围绕当前选中的 Workflow 发起一次运行，并在下方实时观察协作舞台与角色输出。";

  const isRunExecuting = runDetail?.status === "pending" || runDetail?.status === "running";

  const handleStartRun = async () => {
    if (!selectedWorkflow) {
      toast.error("请先选择一个 Workflow");
      return;
    }

    try {
      const result = await startRunMutation.mutateAsync({
        user_input: userInput || undefined,
      });
      storeStartRun(result.workflow_run_id);
      setActiveRunId(result.workflow_run_id);
      setUserInput("");
      toast.success("已在看板中启动工作流");
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "启动工作流失败";
      toast.error(message);
    }
  };

  return (
    <WorkspaceShell
      badge="工作台型"
      title="看板"
      description="选择 Workflow，直接从这里发起运行，实时查看阶段进度、协作舞台和角色输出。"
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
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)]">
        <WorkspacePanel
          title="工作流控制台"
          description="在看板内完成选择、输入和启动，右侧会同步展示当前运行阶段。"
          action={
            <div className="flex items-center gap-2 text-muted-foreground">
              <Sparkles className="size-4" />
            </div>
          }
          contentClassName="flex flex-col gap-4 pt-4"
        >
          {workflowsLoading ? (
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-32" />
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="flex flex-col gap-2">
                <div className="text-sm font-medium text-muted-foreground">选择 Workflow</div>
                <WorkflowSelector
                  workflows={workflows ?? []}
                  value={selectedWorkflow}
                  onChange={setSelectedWorkflow}
                  disabled={isRunExecuting || workflowsLoading}
                />
              </div>

              <div className="flex flex-col gap-2">
                <div className="text-sm font-medium text-muted-foreground">运行输入</div>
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

              <div className="flex items-end">
                <Button
                  onClick={() => void handleStartRun()}
                  disabled={!selectedWorkflow || workflowsLoading || startRunMutation.isPending || isRunExecuting}
                >
                  <Play data-icon="inline-start" />
                  {startRunMutation.isPending ? "启动中..." : isRunExecuting ? "运行中" : "启动工作流"}
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <WorkspaceMetricCard icon={GitFork} label="步骤数" value={selectedWorkflow?.steps.length ?? 0} />
            <WorkspaceMetricCard icon={Layers3} label="涉及部门" value={selectedDepartmentIds.length} />
            <WorkspaceMetricCard icon={Target} label="当前目标" value={selectedWorkflow?.name ?? "等待选择 Workflow"} />
          </div>

          <WorkspacePanel
            tone="muted"
            title="工作流简介"
            description={workflowDescription}
            size="sm"
            contentClassName="pt-0"
          >
            <div />
          </WorkspacePanel>
        </WorkspacePanel>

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
      </div>

      <WorkspacePanel
        title="实时协作工作台"
        description="左侧查看 Workflow 协作舞台，右侧查看按角色分段的输出流。"
      >
        {selectedWorkflow ? (
          <WorkflowCollaborationWorkbench
            steps={selectedWorkflow.steps}
            departments={departments ?? []}
            agents={agents ?? []}
            stepStatuses={mergedStepStatuses}
            stepRuns={runSteps}
          />
        ) : (
          <WorkspaceEmptyState
            icon={Play}
            title="等待加载 Workflow"
            description="选择可执行的 Workflow 后，这里会展示完整的协作舞台。"
            className="h-[360px]"
          />
        )}
      </WorkspacePanel>
    </WorkspaceShell>
  );
}
