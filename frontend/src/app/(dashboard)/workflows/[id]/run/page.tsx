"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Play, Square } from "lucide-react";

import { RunSplitView } from "@/components/runs/run-split-view";
import { RunTimelineView } from "@/components/runs/run-timeline-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { useDepartments } from "@/hooks/use-departments";
import { useCancelRun, useStartRun } from "@/hooks/use-runs";
import { useSSE } from "@/hooks/use-sse";
import { useWorkflow } from "@/hooks/use-workflows";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import { useRunStore } from "@/stores/run-store";
import { toast } from "sonner";

export default function RunWorkflowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: workflow, isLoading } = useWorkflow(id);
  const { data: departments } = useDepartments();
  const startRun = useStartRun(id);
  const cancelRun = useCancelRun();

  const [userInput, setUserInput] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [sseEnabled, setSseEnabled] = useState(false);

  const { startRun: storeStartRun, runStatus, clearRun } = useRunStore();

  useEffect(() => {
    clearRun();
    return () => clearRun();
  }, [clearRun]);

  useSSE({
    runId: runId ?? "",
    enabled: sseEnabled && !!runId,
    onComplete: () => setSseEnabled(false),
  });

  const usedDeptIds = workflow?.steps.filter((step) => step.department).map((step) => step.department!) ?? [];
  const usedDepts = departments?.filter((department) => usedDeptIds.includes(department.id)) ?? [];

  async function handleStart() {
    try {
      clearRun();
      const result = await startRun.mutateAsync({ user_input: userInput });
      const newRunId = result.workflow_run_id;
      setRunId(newRunId);
      storeStartRun(newRunId);
      setSseEnabled(true);
      toast.success("运行已启动");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "启动失败");
    }
  }

  async function handleCancel() {
    if (!runId) return;
    try {
      await cancelRun.mutateAsync(runId);
      setSseEnabled(false);
      toast.success("已取消运行");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "取消失败");
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const isRunning = runStatus === "running" || runStatus === "pending";
  const isDone = runStatus && ["completed", "failed", "cancelled", "interrupted"].includes(runStatus);

  return (
    <WorkspaceShell
      title={workflow?.name ?? "Workflow 运行"}
      description={workflow?.description ?? "从这里发起运行，并在分栏视图和时间线视图中观察执行过程。"}
      actions={
        <Link href="/workflows">
          <Button variant="outline" size="sm">
            <ArrowLeft data-icon="inline-start" />
            返回 Workflow
          </Button>
        </Link>
      }
      meta={runStatus ? <Badge variant={runStatusVariant(runStatus)}>{runStatusLabel(runStatus)}</Badge> : null}
    >
      <WorkspacePanel
        title="运行输入"
        description="输入任务描述、问题或背景信息，然后启动本次 Workflow 运行。"
        contentClassName="flex flex-col gap-3 pt-4"
      >
        <Input
          id="user-input"
          value={userInput}
          onChange={(event) => setUserInput(event.target.value)}
          placeholder="输入任务描述、问题或背景信息…"
          disabled={isRunning}
        />
        <div className="flex flex-wrap gap-2">
          <Button onClick={handleStart} disabled={isRunning || startRun.isPending}>
            <Play data-icon="inline-start" />
            {isRunning ? "运行中…" : "启动运行"}
          </Button>
          {isRunning ? (
            <Button variant="destructive" onClick={handleCancel} disabled={cancelRun.isPending}>
              <Square data-icon="inline-start" />
              取消
            </Button>
          ) : null}
          {isDone && runId ? (
            <Link href={`/runs/${runId}`}>
              <Button variant="outline">查看报告</Button>
            </Link>
          ) : null}
        </div>
      </WorkspacePanel>

      <Tabs defaultValue="split" className="flex flex-col gap-3">
        <TabsList>
          <TabsTrigger value="split">分栏视图</TabsTrigger>
          <TabsTrigger value="timeline">时间线视图</TabsTrigger>
        </TabsList>

        <TabsContent value="split">
          <RunSplitView steps={workflow?.steps ?? []} departments={usedDepts} />
        </TabsContent>

        <TabsContent value="timeline">
          <div className="h-[500px]">
            <RunTimelineView />
          </div>
        </TabsContent>
      </Tabs>
    </WorkspaceShell>
  );
}
