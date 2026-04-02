"use client";

import { useEffect, useMemo, useState } from "react";
import {
  GitFork,
  Layers3,
  Loader2,
  Play,
  Sparkles,
  Target,
} from "lucide-react";
import { useAgents } from "@/hooks/use-agents";
import { useDepartments } from "@/hooks/use-departments";
import { useRun, useRuns, useRunSteps, useStartRun } from "@/hooks/use-runs";
import { useSSE } from "@/hooks/use-sse";
import { useWorkflows } from "@/hooks/use-workflows";
import { BoardRecentRuns } from "@/components/board/board-recent-runs";
import { BoardSummaryCards } from "@/components/board/board-summary-cards";
import { RunProgressBanner } from "@/components/board/run-progress-banner";
import { RunSplitView } from "@/components/runs/run-split-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { useRunStore } from "@/stores/run-store";
import type { WorkflowResponse } from "@/types/api";

export default function BoardPage() {
  const { data: workflows, isLoading: workflowsLoading } = useWorkflows();
  const { data: departments, isLoading: departmentsLoading } = useDepartments();
  const { data: agents, isLoading: agentsLoading } = useAgents();
  const { data: runs } = useRuns();

  const [selectedWorkflow, setSelectedWorkflow] = useState<WorkflowResponse | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [userInput, setUserInput] = useState("");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);

  const { data: runDetail } = useRun(activeRunId ?? "");
  const { data: runSteps } = useRunSteps(activeRunId ?? "");
  const startRunMutation = useStartRun(selectedWorkflow?.id ?? "");

  const storeStartRun = useRunStore((s) => s.startRun);
  const clearRun = useRunStore((s) => s.clearRun);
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

  const filteredWorkflows =
    workflows?.filter((workflow) =>
      workflow.name.toLowerCase().includes(searchQuery.toLowerCase()),
    ) ?? [];

  const workflowNameMap = useMemo(
    () => Object.fromEntries((workflows ?? []).map((workflow) => [workflow.id, workflow.name])),
    [workflows],
  );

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

  const selectedDepartments = useMemo(
    () =>
      (departments ?? []).filter((department) => selectedDepartmentIds.includes(department.id)),
    [departments, selectedDepartmentIds],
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

  const activeRunCount = useMemo(
    () =>
      (runs ?? []).filter((run) => run.status === "pending" || run.status === "running").length,
    [runs],
  );

  const workflowDescription =
    selectedWorkflow?.description?.trim() ||
    "围绕当前选中的 Workflow 发起一次运行，并在下方实时观察 DAG 与协作输出。";

  const isRunExecuting =
    runDetail?.status === "pending" || runDetail?.status === "running";

  const handleWorkflowSelect = (workflow: WorkflowResponse) => {
    setSelectedWorkflow(workflow);
    setSearchQuery("");
    setIsSearching(false);
  };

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
    <div className="space-y-6 p-8">
      <div className="space-y-3">
        <Badge variant="outline" className="w-fit">
          工作台型
        </Badge>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">看板</h1>
            <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
              选择 Workflow，直接从这里发起运行，实时查看阶段进度、DAG 状态和协作输出。
            </p>
          </div>
          {selectedWorkflow && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <Badge variant="secondary">{selectedWorkflow.name}</Badge>
              <span>{selectedWorkflow.steps.length} 个步骤</span>
              <span>·</span>
              <span>{selectedDepartmentIds.length} 个部门</span>
            </div>
          )}
        </div>
      </div>

      <BoardSummaryCards
        workflowCount={workflows?.length ?? 0}
        agentCount={agents?.length ?? 0}
        departmentCount={departments?.length ?? 0}
        activeRunCount={activeRunCount}
      />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)]">
        <Card className="border-border/60 bg-card/95 shadow-sm">
          <CardHeader className="border-b border-border/50">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Sparkles className="h-4 w-4" />
              <CardTitle className="text-base">工作流控制台</CardTitle>
            </div>
            <CardDescription>在看板内完成选择、输入和启动，右侧会同步展示当前运行阶段。</CardDescription>
          </CardHeader>

          <CardContent className="space-y-4 pt-4">
            {workflowsLoading ? (
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-32" />
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">选择 Workflow</label>
                  <div className="relative">
                    <Input
                      placeholder="搜索或选择 Workflow..."
                      value={
                        isSearching ? searchQuery : selectedWorkflow?.name ?? ""
                      }
                      onChange={(event) => {
                        setSearchQuery(event.target.value);
                        setIsSearching(true);
                      }}
                      onFocus={() => setIsSearching(true)}
                      onBlur={() => {
                        window.setTimeout(() => setIsSearching(false), 150);
                      }}
                      disabled={isRunExecuting || workflowsLoading}
                    />

                    {isSearching && filteredWorkflows.length > 0 && (
                      <div className="absolute left-0 right-0 top-full z-20 mt-1 rounded-md border bg-popover shadow-md">
                        <ScrollArea className="h-48">
                          <div className="p-1">
                            {filteredWorkflows.map((workflow) => (
                              <button
                                key={workflow.id}
                                type="button"
                                onClick={() => handleWorkflowSelect(workflow)}
                                className="w-full rounded-sm px-3 py-2 text-left text-sm transition-colors hover:bg-accent"
                              >
                                <div className="truncate font-medium">{workflow.name}</div>
                                <div className="truncate text-xs text-muted-foreground">
                                  {workflow.steps.length} 个步骤
                                </div>
                              </button>
                            ))}
                          </div>
                        </ScrollArea>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">运行输入</label>
                  <Input
                    placeholder="例如：分析贵州茅台，重点关注近期资金流与风险点"
                    value={userInput}
                    onChange={(event) => setUserInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !startRunMutation.isPending) {
                        void handleStartRun();
                      }
                    }}
                    disabled={
                      !selectedWorkflow || startRunMutation.isPending || isRunExecuting
                    }
                  />
                </div>

                <div className="flex items-end">
                  <Button
                    onClick={() => void handleStartRun()}
                    disabled={
                      !selectedWorkflow ||
                      workflowsLoading ||
                      startRunMutation.isPending ||
                      isRunExecuting
                    }
                    className="w-full gap-2 md:w-auto"
                  >
                    {startRunMutation.isPending ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        启动中...
                      </>
                    ) : isRunExecuting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        运行中
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        启动工作流
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border/60 bg-background/80 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <GitFork className="h-3.5 w-3.5" />
                  <span>步骤数</span>
                </div>
                <div className="mt-2 text-xl font-semibold">
                  {selectedWorkflow?.steps.length ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/80 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Layers3 className="h-3.5 w-3.5" />
                  <span>涉及部门</span>
                </div>
                <div className="mt-2 text-xl font-semibold">{selectedDepartmentIds.length}</div>
              </div>
              <div className="rounded-xl border border-border/60 bg-background/80 px-4 py-3">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Target className="h-3.5 w-3.5" />
                  <span>当前目标</span>
                </div>
                <div className="mt-2 text-sm font-medium text-foreground">
                  {selectedWorkflow?.name ?? "等待选择 Workflow"}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-dashed border-border/70 bg-muted/20 px-4 py-4">
              <div className="text-sm font-medium">工作流简介</div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {workflowDescription}
              </p>
            </div>
          </CardContent>
        </Card>

        <RunProgressBanner
          runId={activeRunId}
          workflowName={selectedWorkflow?.name}
          status={runDetail?.status ?? null}
          currentStepId={runDetail?.current_step_id}
          startedAt={runDetail?.started_at}
          totalSteps={stepStatusSummary.total}
          completedSteps={stepStatusSummary.completed}
          runningSteps={stepStatusSummary.running}
          failedSteps={stepStatusSummary.failed}
          pendingSteps={stepStatusSummary.pending}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.55fr)]">
        <Card className="border-border/60 bg-card/95 shadow-sm">
          <CardHeader className="border-b border-border/50">
            <div className="flex items-center gap-2 text-muted-foreground">
              <GitFork className="h-4 w-4" />
              <CardTitle className="text-base">实时协作工作台</CardTitle>
            </div>
            <CardDescription>左侧查看 DAG 状态，右侧查看 Department 输出流。</CardDescription>
          </CardHeader>
          <CardContent className="px-0 pb-0 pt-4">
            {selectedWorkflow ? (
              <div className="px-4 pb-4">
                <RunSplitView
                  steps={selectedWorkflow.steps}
                  departments={selectedDepartments}
                  heightClassName="h-[760px] min-h-[760px]"
                />
              </div>
            ) : (
              <div className="px-4 pb-4">
                <div className="flex h-[360px] items-center justify-center rounded-xl border border-dashed border-border/70 bg-muted/20 text-sm text-muted-foreground">
                  等待加载 Workflow...
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {workflowsLoading || departmentsLoading || agentsLoading ? (
          <Card className="border-border/60 bg-card/95 shadow-sm">
            <CardHeader>
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-4 w-40" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-20 w-full" />
            </CardContent>
          </Card>
        ) : (
          <BoardRecentRuns
            runs={runs ?? []}
            workflowNameMap={workflowNameMap}
            activeRunId={activeRunId}
          />
        )}
      </div>
    </div>
  );
}
