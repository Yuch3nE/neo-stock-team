"use client";

import { use, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Play, Square, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkflow } from "@/hooks/use-workflows";
import { useStartRun, useCancelRun } from "@/hooks/use-runs";
import { useDepartments } from "@/hooks/use-departments";
import { useSSE } from "@/hooks/use-sse";
import { useRunStore } from "@/stores/run-store";
import { RunSplitView } from "@/components/runs/run-split-view";
import { RunTimelineView } from "@/components/runs/run-timeline-view";
import { toast } from "sonner";

export default function RunWorkflowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();

  const { data: workflow, isLoading } = useWorkflow(id);
  const { data: departments } = useDepartments();
  const startRun = useStartRun(id);
  const cancelRun = useCancelRun();

  const [userInput, setUserInput] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [sseEnabled, setSseEnabled] = useState(false);

  const { startRun: storeStartRun, runStatus, clearRun } = useRunStore();

  useSSE({
    runId: runId ?? "",
    enabled: sseEnabled && !!runId,
    onComplete: () => setSseEnabled(false),
  });

  // 获取 Workflow 中引用到的 Department 信息
  const usedDeptIds = workflow?.steps
    .filter((s) => s.department)
    .map((s) => s.department!)
    ?? [];
  const usedDepts = departments?.filter((d) => usedDeptIds.includes(d.id)) ?? [];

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
      <div className="p-8 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  const isRunning = runStatus === "running" || runStatus === "pending";
  const isDone = runStatus && ["completed", "failed", "cancelled", "interrupted"].includes(runStatus);

  return (
    <div className="p-8 max-w-5xl">
      {/* 标题 */}
      <div className="flex items-center gap-3 mb-6">
        <Link href="/workflows">
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold">{workflow?.name}</h1>
          {workflow?.description && (
            <p className="text-sm text-muted-foreground mt-0.5">{workflow.description}</p>
          )}
        </div>
        {runStatus && (
          <Badge
            variant={
              runStatus === "completed"
                ? "default"
                : runStatus === "failed"
                ? "destructive"
                : "secondary"
            }
          >
            {runStatus}
          </Badge>
        )}
      </div>

      {/* 输入区 */}
      <div className="space-y-3 mb-6">
        <Label htmlFor="user-input">用户输入（User Input）</Label>
        <Textarea
          id="user-input"
          value={userInput}
          onChange={(e) => setUserInput(e.target.value)}
          rows={3}
          placeholder="输入任务描述、问题或背景信息…"
          disabled={isRunning}
        />
        <div className="flex gap-2">
          <Button
            onClick={handleStart}
            disabled={isRunning || startRun.isPending}
          >
            <Play className="h-4 w-4 mr-2" />
            {isRunning ? "运行中…" : "启动运行"}
          </Button>
          {isRunning && (
            <Button variant="destructive" onClick={handleCancel} disabled={cancelRun.isPending}>
              <Square className="h-4 w-4 mr-2" />
              取消
            </Button>
          )}
          {isDone && runId && (
            <Link href={`/runs/${runId}`}>
              <Button variant="outline">查看报告</Button>
            </Link>
          )}
        </div>
      </div>

      {/* 流式展示 — 双视图 */}
      <Tabs defaultValue="split" className="space-y-3">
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
    </div>
  );
}
