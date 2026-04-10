"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Play } from "lucide-react";

import { WorkflowCollaborationGraph } from "@/components/board/workflow-collaboration-graph";
import { StreamingPanel } from "@/components/runs/streaming-panel";
import { WorkflowSelector } from "@/components/workspace/workflow-selector";
import { WorkspaceEmptyState } from "@/components/workspace/workspace-empty-state";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { WorkspaceMetricCard } from "@/components/workspace/workspace-metric-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAgents } from "@/hooks/use-agents";
import { useDepartments } from "@/hooks/use-departments";
import { useRun, useStartRun } from "@/hooks/use-runs";
import { useSSE } from "@/hooks/use-sse";
import { useWorkflows } from "@/hooks/use-workflows";
import { useRunStore } from "@/stores/run-store";
import { buildWorkflowCollaborationModel } from "@/lib/workflow-collaboration";
import { getWorkspaceStatusMeta } from "@/lib/workspace-status";
import { toast } from "sonner";
import type { WorkflowResponse } from "@/types/api";

export default function WorkspacePage() {
  const { data: workflows, isLoading: workflowsLoading } = useWorkflows();
  const { data: departments } = useDepartments();
  const { data: agents } = useAgents();

  const [selectedWorkflow, setSelectedWorkflow] = useState<WorkflowResponse | null>(null);
  const [userInput, setUserInput] = useState("");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);

  const { data: runDetail } = useRun(activeRunId ?? "");
  const startRun = useStartRun(selectedWorkflow?.id ?? "");

  useSSE({
    runId: activeRunId ?? "",
    enabled: !!activeRunId,
    onComplete: () => {
      toast.success("流程执行完成");
    },
  });

  const stepStatuses = useRunStore((s) => s.stepStatuses);
  const discoveredDepartments = useRunStore((s) => s.discoveredDepartments);
  const events = useRunStore((s) => s.events);

  const collaborationModel = useMemo(
    () =>
      selectedWorkflow
        ? buildWorkflowCollaborationModel({
            steps: selectedWorkflow.steps,
            departments: departments ?? [],
            agents: agents ?? [],
            collectorId: selectedWorkflow.collector_id,
            stepStatuses,
            events,
          })
        : null,
    [selectedWorkflow, departments, agents, stepStatuses, events]
  );

  useEffect(() => {
    if (!selectedWorkflow && workflows && workflows.length > 0) {
      setSelectedWorkflow(workflows[0]);
    }
  }, [workflows, selectedWorkflow]);

  const handleStartRun = async () => {
    if (!selectedWorkflow) {
      toast.error("请先选择一个流程");
      return;
    }

    try {
      const result = await startRun.mutateAsync({
        user_input: userInput || undefined,
      });

      setActiveRunId(result.workflow_run_id);
      setUserInput("");
      toast.success("流程已启动");
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "启动流程失败";
      toast.error(errorMsg);
    }
  };

  const allDeptIds = new Set((departments ?? []).map((department) => department.id));
  const mergedDepartments = [...(departments ?? []), ...discoveredDepartments.filter((department) => !allDeptIds.has(department.id))];
  const selectedStepCount = selectedWorkflow?.steps.length ?? 0;
  const selectedDeptCount = new Set((selectedWorkflow?.steps ?? []).map((step) => step.department).filter(Boolean)).size;
  const runStatusMeta = getWorkspaceStatusMeta(runDetail?.status);
  const RunStatusIcon = runStatusMeta.icon;

  return (
    <WorkspaceShell
      badge="实时工作空间"
      title="工作空间"
      description="选择流程、补充任务输入并实时查看结构与各节点输出，适合快速试跑和观察执行状态。"
      meta={
        selectedWorkflow ? (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Badge variant="secondary">{selectedWorkflow.name}</Badge>
            <span>{selectedStepCount} 个步骤</span>
            <span>·</span>
            <span>{selectedDeptCount} 个部门</span>
          </div>
        ) : null
      }
    >
      <WorkspacePanel
        title="流程控制台"
        description="选择流程、补充任务输入并启动运行，当前执行状态会在下方即时回显。"
        contentClassName="flex flex-col gap-4 pt-4"
      >
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="flex flex-col gap-2">
            <div className="text-sm font-medium text-muted-foreground">选择流程</div>
            <WorkflowSelector
              workflows={workflows ?? []}
              value={selectedWorkflow}
              onChange={setSelectedWorkflow}
              disabled={workflowsLoading || startRun.isPending}
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="text-sm font-medium text-muted-foreground">任务输入（可选）</div>
            <Input
              placeholder="输入这次任务的目标或补充说明..."
              value={userInput}
              onChange={(event) => setUserInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !startRun.isPending) {
                  void handleStartRun();
                }
              }}
              disabled={startRun.isPending || !selectedWorkflow}
            />
          </div>

          <div className="flex items-end">
            <Button onClick={() => void handleStartRun()} disabled={startRun.isPending || !selectedWorkflow || workflowsLoading}>
              <Play data-icon="inline-start" />
              {startRun.isPending ? "启动中..." : "启动流程"}
            </Button>
          </div>
        </div>

        {activeRunId && runDetail ? (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-muted/20 px-4 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex size-9 items-center justify-center rounded-xl bg-background">
                <RunStatusIcon className={runDetail.status === "running" ? "animate-spin" : undefined} />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">运行 ID: {activeRunId.slice(0, 8)}…</div>
                <div className="text-xs text-muted-foreground">
                  {runDetail.started_at
                    ? `启动于 ${formatDistanceToNow(new Date(runDetail.started_at), { addSuffix: true, locale: zhCN })}`
                    : "等待启动时间"}
                </div>
              </div>
            </div>
            <Badge variant={runStatusMeta.badgeVariant}>{runStatusMeta.label}</Badge>
          </div>
        ) : null}
      </WorkspacePanel>

      <div className="grid flex-1 gap-4 xl:grid-cols-[minmax(360px,0.9fr)_minmax(0,1.1fr)]">
        <WorkspacePanel
          title="流程结构"
          description={selectedWorkflow?.name ?? "选择流程后查看结构与执行状态。"}
          className="overflow-hidden"
          contentClassName="flex flex-1 flex-col pt-0"
        >
          {selectedWorkflow && selectedWorkflow.steps.length > 0 && collaborationModel ? (
            <div className="flex-1 overflow-hidden rounded-lg bg-muted/30">
              <WorkflowCollaborationGraph model={collaborationModel} height="100%" />
            </div>
          ) : (
            <WorkspaceEmptyState
              icon={Play}
              title="暂无流程步骤"
              description="选择一个可运行的流程后，这里会展示它的结构。"
              className="flex-1"
            />
          )}
        </WorkspacePanel>

        <WorkspacePanel
          title="执行日志"
          description={activeRunId ? "实时输出流" : "执行流程后显示日志"}
          className="overflow-hidden"
          contentClassName="flex flex-1 flex-col pt-0"
        >
          {!activeRunId ? (
            <WorkspaceEmptyState icon={Play} title="点击启动流程" description="执行开始后，这里会按部门显示实时输出。" className="flex-1" />
          ) : mergedDepartments.length === 0 ? (
            <WorkspaceEmptyState
              icon={runStatusMeta.icon}
              title="等待执行中"
              description="运行刚刚启动，系统还没有发现可展示的部门输出。"
              className="flex-1"
            />
          ) : (
            <ScrollArea className="flex-1">
              <div className="flex flex-col gap-3 p-4">
                {mergedDepartments.map((department) => {
                  const step = selectedWorkflow?.steps.find((item) => item.department === department.id);
                  return (
                    <div key={department.id} className="min-h-48 overflow-hidden rounded-lg border border-border/60 bg-background">
                      <StreamingPanel departmentId={department.id} stepId={step?.id} title={department.name} />
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </WorkspacePanel>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <WorkspaceMetricCard icon={Play} label="已选流程" value={selectedWorkflow?.name ?? "未选择"} />
        <WorkspaceMetricCard icon={Play} label="步骤数" value={selectedStepCount} />
        <WorkspaceMetricCard icon={Play} label="涉及部门" value={selectedDeptCount} />
      </div>
    </WorkspaceShell>
  );
}
