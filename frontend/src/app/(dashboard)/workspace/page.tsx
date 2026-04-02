"use client";

import { useState, useCallback, useEffect } from "react";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Play, Loader2, AlertCircle, CheckCircle2, Clock } from "lucide-react";
import { useWorkflows, useWorkflowTopology } from "@/hooks/use-workflows";
import { useStartRun, useRunSteps, useRun } from "@/hooks/use-runs";
import { useDepartments } from "@/hooks/use-departments";
import { useAgents } from "@/hooks/use-agents";
import { DagPreview } from "@/components/workflows/dag-preview";
import { StreamingPanel } from "@/components/runs/streaming-panel";
import { useSSE } from "@/hooks/use-sse";
import { useRunStore } from "@/stores/run-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "sonner";
import type { WorkflowResponse } from "@/types/api";

export default function WorkspacePage() {
  const { data: workflows, isLoading: workflowsLoading } = useWorkflows();
  const { data: departments } = useDepartments();
  const { data: agents } = useAgents();
  
  const [selectedWorkflow, setSelectedWorkflow] = useState<WorkflowResponse | null>(null);
  const [userInput, setUserInput] = useState("");
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // 获取选中工作流的拓扑信息
  const { data: topology } = useWorkflowTopology(selectedWorkflow?.id ?? "");
  
  // 获取当前运行的step数据
  const { data: runSteps } = useRunSteps(activeRunId ?? "");
  const { data: runDetail } = useRun(activeRunId ?? "");

  // 启动运行的mutation
  const startRun = useStartRun(selectedWorkflow?.id ?? "");

  // SSE hook 用于实时更新
  const { disconnect: disconnectSSE } = useSSE({
    runId: activeRunId ?? "",
    enabled: !!activeRunId,
    onComplete: () => {
      toast.success("工作流执行完成");
    },
  });

  // 获取运行状态和步骤状态
  const stepStatuses = useRunStore((s) => s.stepStatuses);
  const discoveredDepartments = useRunStore((s) => s.discoveredDepartments);

  // 初始化时选择第一个工作流
  useEffect(() => {
    if (!selectedWorkflow && workflows && workflows.length > 0) {
      setSelectedWorkflow(workflows[0]);
    }
  }, [workflows, selectedWorkflow]);

  // 过滤工作流
  const filteredWorkflows = workflows?.filter((wf) =>
    wf.name.toLowerCase().includes(searchQuery.toLowerCase())
  ) ?? [];

  const handleWorkflowSelect = (workflow: WorkflowResponse) => {
    setSelectedWorkflow(workflow);
    setSearchQuery("");
    setIsSearching(false);
  };

  const handleStartRun = async () => {
    if (!selectedWorkflow) {
      toast.error("请先选择一个工作流");
      return;
    }

    try {
      const result = await startRun.mutateAsync({
        user_input: userInput || undefined,
      });

      setActiveRunId(result.workflow_run_id);
      setUserInput("");
      toast.success("工作流已启动");
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "启动工作流失败";
      toast.error(errorMsg);
    }
  };

  // 部门映射
  const deptMap = Object.fromEntries(
    (departments ?? []).map((d) => [d.id, d.name])
  );
  const agentMap = Object.fromEntries(
    (agents ?? []).map((a) => [a.id, a.name])
  );

  // 合并发现的部门
  const allDeptIds = new Set((departments ?? []).map((d) => d.id));
  const mergedDepartments = [
    ...(departments ?? []),
    ...discoveredDepartments.filter((d) => !allDeptIds.has(d.id)),
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      {/* 顶部控制栏 */}
      <div className="border-b bg-card p-4 shadow-sm">
        <div className="mx-auto max-w-full space-y-4">
          <div className="flex items-end gap-3">
            {/* 工作流选择器 */}
            <div className="flex-1 space-y-2">
              <label className="text-sm font-medium text-muted-foreground">选择工作流</label>
              <div className="relative">
                <Input
                  placeholder="搜索或选择工作流..."
                  value={isSearching ? searchQuery : selectedWorkflow?.name ?? ""}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearching(true);
                  }}
                  onFocus={() => setIsSearching(true)}
                  onBlur={() => {
                    setTimeout(() => setIsSearching(false), 150);
                  }}
                  disabled={workflowsLoading}
                  className="pr-2"
                />
                
                {/* 工作流下拉列表 */}
                {isSearching && filteredWorkflows.length > 0 && (
                  <div className="absolute top-full left-0 right-0 z-50 mt-1 border rounded-md bg-popover shadow-md">
                    <ScrollArea className="h-48">
                      <div className="p-1">
                        {filteredWorkflows.map((wf) => (
                          <button
                            key={wf.id}
                            onClick={() => handleWorkflowSelect(wf)}
                            className="w-full text-left px-3 py-2 rounded-sm hover:bg-accent text-sm transition-colors"
                          >
                            <div className="font-medium truncate">{wf.name}</div>
                            <div className="text-xs text-muted-foreground truncate">
                              {wf.steps.length} steps
                            </div>
                          </button>
                        ))}
                      </div>
                    </ScrollArea>
                  </div>
                )}
              </div>
            </div>

            {/* 用户输入 */}
            <div className="flex-1 space-y-2">
              <label className="text-sm font-medium text-muted-foreground">用户输入（可选）</label>
              <Input
                placeholder="输入工作流参数或指令..."
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !startRun.isPending) {
                    handleStartRun();
                  }
                }}
                disabled={startRun.isPending || !selectedWorkflow}
              />
            </div>

            {/* 启动按钮 */}
            <Button
              onClick={handleStartRun}
              disabled={startRun.isPending || !selectedWorkflow || workflowsLoading}
              className="gap-2"
            >
              {startRun.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  启动中...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  启动工作流
                </>
              )}
            </Button>
          </div>

          {/* 当前运行信息 */}
          {activeRunId && runDetail && (
            <div className="flex items-center gap-3 rounded-lg border bg-muted/30 p-3">
              <div className="flex flex-1 items-center gap-3">
                <div className="flex items-center gap-2">
                  {runDetail.status === "running" && (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                  )}
                  {runDetail.status === "completed" && (
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                  )}
                  {runDetail.status === "failed" && (
                    <AlertCircle className="h-4 w-4 text-red-500" />
                  )}
                  {runDetail.status === "pending" && (
                    <Clock className="h-4 w-4 text-yellow-500" />
                  )}
                </div>
                <div>
                  <div className="text-sm font-medium">运行 ID: {activeRunId.slice(0, 8)}…</div>
                  <div className="text-xs text-muted-foreground">
                    {runDetail.started_at && (
                      <>
                        启动于 {formatDistanceToNow(new Date(runDetail.started_at), { addSuffix: true, locale: zhCN })}
                      </>
                    )}
                  </div>
                </div>
              </div>
              <Badge variant={runDetail.status === "completed" ? "default" : runDetail.status === "failed" ? "destructive" : "secondary"}>
                {runDetail.status}
              </Badge>
            </div>
          )}
        </div>
      </div>

      {/* 主内容区域 */}
      <div className="flex flex-1 overflow-hidden gap-4 p-4">
        {/* 左侧面板：工作流图 */}
        <div className="flex flex-col rounded-lg border bg-card shadow-sm overflow-hidden" style={{ width: "35%" }}>
          <div className="border-b bg-muted/30 px-4 py-3">
            <h3 className="text-sm font-semibold">工作流 DAG</h3>
            {selectedWorkflow && (
              <p className="text-xs text-muted-foreground mt-1">{selectedWorkflow.name}</p>
            )}
          </div>
          
          {selectedWorkflow && selectedWorkflow.steps.length > 0 ? (
            <div className="flex-1 overflow-hidden bg-slate-50 dark:bg-slate-900/50">
              <DagPreview
                steps={selectedWorkflow.steps}
                stepStatuses={stepStatuses}
                height="100%"
              />
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <AlertCircle className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">暂无步骤信息</p>
              </div>
            </div>
          )}
        </div>

        {/* 右侧面板：执行日志 */}
        <div className="flex-1 flex flex-col rounded-lg border bg-card shadow-sm overflow-hidden">
          <div className="border-b bg-muted/30 px-4 py-3">
            <h3 className="text-sm font-semibold">节点执行日志</h3>
            <p className="text-xs text-muted-foreground mt-1">
              {activeRunId ? "实时输出流" : "执行工作流后显示日志"}
            </p>
          </div>

          {!activeRunId ? (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              <div className="text-center">
                <Play className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p className="text-sm">点击"启动工作流"开始执行</p>
              </div>
            </div>
          ) : mergedDepartments.length === 0 ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center text-muted-foreground">
                <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin" />
                <p className="text-sm">等待执行中...</p>
              </div>
            </div>
          ) : (
            <ScrollArea className="flex-1">
              <div className="space-y-3 p-4">
                {mergedDepartments.map((dept) => {
                  const step = selectedWorkflow?.steps.find((s) => s.department === dept.id);
                  return (
                    <div
                      key={dept.id}
                      className="rounded-lg border bg-background overflow-hidden min-h-48"
                    >
                      <StreamingPanel
                        departmentId={dept.id}
                        stepId={step?.id}
                        title={deptMap[dept.id] || dept.name}
                      />
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </div>
      </div>
    </div>
  );
}