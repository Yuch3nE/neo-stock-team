"use client";

import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, FileText, GitFork } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";

import { DataAttachmentViewer } from "@/components/reports/data-attachment-viewer";
import { MarkdownRenderer } from "@/components/reports/markdown-renderer";
import { RunSplitView } from "@/components/runs/run-split-view";
import { RunTimelineView } from "@/components/runs/run-timeline-view";
import { DagPreview } from "@/components/workflows/dag-preview";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkspaceEmptyState } from "@/components/workspace/workspace-empty-state";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { useCollectors } from "@/hooks/use-collectors";
import { useDepartments } from "@/hooks/use-departments";
import { useRun, useRunDocs, useRunSteps } from "@/hooks/use-runs";
import { useSSE } from "@/hooks/use-sse";
import { useWorkflow } from "@/hooks/use-workflows";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import { useRunStore } from "@/stores/run-store";

function stepStatusVariant(status: string) {
  switch (status) {
    case "completed":
      return "default" as const;
    case "failed":
      return "destructive" as const;
    default:
      return "secondary" as const;
  }
}

function stepStatusLabel(status: string) {
  const map: Record<string, string> = {
    pending: "等待",
    running: "运行中",
    completed: "已完成",
    failed: "失败",
    skipped: "跳过",
  };
  return map[status] ?? status;
}

function workModeLabel(mode: string) {
  const map: Record<string, string> = {
    sequential: "顺序协作",
    debate: "辩论模式",
    simplified: "简化模式",
  };
  return map[mode] ?? mode;
}

export default function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: run, isLoading: runLoading } = useRun(id);
  const { data: steps } = useRunSteps(id);
  const { data: docs } = useRunDocs(id);
  const { data: workflow } = useWorkflow(run?.workflow_id ?? "");
  const { data: departments } = useDepartments();
  const { data: collectors } = useCollectors();
  const [sseLoaded, setSseLoaded] = useState(false);

  const { startRun: storeStartRun, clearRun } = useRunStore();
  const storeEvents = useRunStore((state) => state.events);
  const storeStepStatuses = useRunStore((state) => state.stepStatuses);

  useEffect(() => {
    if (id) {
      clearRun();
      storeStartRun(id);
      setSseLoaded(true);
    }
    return () => {
      clearRun();
      setSseLoaded(false);
    };
  }, [id, clearRun, storeStartRun]);

  useSSE({
    runId: id,
    enabled: sseLoaded,
    onComplete: () => {},
  });

  const apiStepStatuses = Object.fromEntries((steps ?? []).map((step) => [step.step_id, step.status]));
  const mergedStepStatuses = { ...apiStepStatuses, ...storeStepStatuses };

  const usedDeptIds = workflow?.steps.filter((step) => step.department).map((step) => step.department!) ?? [];
  const usedDepts = departments?.filter((department) => usedDeptIds.includes(department.id)) ?? [];
  const collectorAttached = !!(workflow?.collector_id);

  // 部门/collector 名称查找表
  const deptNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (departments) departments.forEach((d) => (map[d.id] = d.name));
    return map;
  }, [departments]);
  const collectorNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    if (collectors) collectors.forEach((c) => (map[c.id] = c.name));
    return map;
  }, [collectors]);

  // source_id → 名称映射表（部门 + 采集器合并）
  const sourceNameMap = useMemo(() => {
    return { ...deptNameMap, ...collectorNameMap } as Record<string, string>;
  }, [deptNameMap, collectorNameMap]);

  // 优先取 workflow 级归纳报告，其次取 markdown 类型或最后一个 final_result
  const finalDoc =
    docs?.find((doc) => doc.source_type === "workflow") ??
    docs?.find((doc) => doc.doc_type === "markdown") ??
    docs?.findLast((doc) => doc.doc_type === "final_result") ??
    null;
  // 附件 = 剔除 workflow 级归纳后的全部文档（部门 final_result + data_attachment 均保留）
  const attachments = docs?.filter((doc) => doc.source_type !== "workflow") ?? [];

  // 报告来源标签
  const reportSourceLabel = finalDoc
    ? finalDoc.source_type === "workflow"
      ? "由系统自动归纳生成"
      : `来源：${sourceNameMap[finalDoc.source_id] ?? finalDoc.source_id}`
    : null;

  if (runLoading) {
    return (
      <div className="flex flex-col gap-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!run) {
    return <div className="p-8 text-muted-foreground">运行记录不存在</div>;
  }

  return (
    <WorkspaceShell
      title={`${run.id.slice(0, 12)}…`}
      description={`创建于 ${formatDistanceToNow(new Date(run.created_at), { addSuffix: true, locale: zhCN })}${workflow ? ` · ${workflow.name}` : ""}`}
      actions={
        <Link href="/runs">
          <Button variant="outline" size="sm">
            <ArrowLeft data-icon="inline-start" />
            返回运行历史
          </Button>
        </Link>
      }
      meta={<Badge variant={runStatusVariant(run.status)}>{runStatusLabel(run.status)}</Badge>}
    >
      <Tabs defaultValue="overview" className="flex flex-col gap-3">
        <TabsList>
          <TabsTrigger value="overview">概览</TabsTrigger>
          <TabsTrigger value="stream">输出流</TabsTrigger>
          <TabsTrigger value="timeline">
            时间线
            {storeEvents.length > 0 ? (
              <Badge variant="secondary" className="ml-1.5 text-[10px]">
                {storeEvents.filter((event) => event.event_type !== "agent.streaming_delta").length}
              </Badge>
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="report">报告</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="flex flex-col gap-6">
          {run.user_input ? (
            <WorkspacePanel title="用户输入">
              <p className="whitespace-pre-wrap text-sm text-foreground/90">{run.user_input}</p>
            </WorkspacePanel>
          ) : null}

          {workflow ? (
            <WorkspacePanel title={`执行 DAG · ${workflow.name}`}>
              <div className="h-[420px] rounded-md border border-border/60 bg-muted/30">
                <DagPreview steps={workflow.steps} stepStatuses={mergedStepStatuses} collectorAttached={collectorAttached} collectorName={workflow.collector_id ? collectorNameMap[workflow.collector_id] : undefined} />
              </div>
            </WorkspacePanel>
          ) : null}

          {steps && steps.length > 0 ? (
            <WorkspacePanel title="部门执行状态">
              <div className="flex flex-col gap-2">
                {steps.map((step) => {
                  const displayName = step.collector_id
                    ? collectorNameMap[step.collector_id] ?? step.collector_id
                    : step.department_id
                      ? deptNameMap[step.department_id] ?? step.department_id
                      : step.step_id;
                  return (
                  <div key={step.id} className="flex items-center justify-between border-b border-border/50 py-1.5 text-sm last:border-0">
                    <div className="flex items-center gap-3">
                      <span className="font-medium">{displayName}</span>
                      {step.collector_id ? (
                        <Badge variant="outline" className="text-[10px]">
                          采集器
                        </Badge>
                      ) : step.work_mode ? (
                        <Badge variant="outline" className="text-[10px]">
                          {workModeLabel(step.work_mode)}
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2">
                      {step.current_phase ? <span className="text-xs text-muted-foreground">{step.current_phase}</span> : null}
                      <Badge variant={stepStatusVariant(step.status)} className="text-[10px]">
                        {stepStatusLabel(step.status)}
                      </Badge>
                    </div>
                  </div>
                  );
                })}
              </div>
            </WorkspacePanel>
          ) : null}

          {run.status === "failed" && run.failure_reason ? (
            <Alert variant="destructive">
              <GitFork />
              <AlertTitle>运行失败</AlertTitle>
              <AlertDescription>{run.failure_reason}</AlertDescription>
            </Alert>
          ) : null}
        </TabsContent>

        <TabsContent value="stream">
          <RunSplitView steps={workflow?.steps ?? []} departments={usedDepts} collectorAttached={collectorAttached} collectorName={workflow?.collector_id ? collectorNameMap[workflow.collector_id] : undefined} />
        </TabsContent>

        <TabsContent value="timeline">
          <div className="h-[500px]">
            <RunTimelineView />
          </div>
        </TabsContent>

        <TabsContent value="report" className="flex flex-col gap-6">
          {workflow?.report_prompt ? (
            <details className="group rounded-md border border-border/60 bg-muted/30 text-sm">
              <summary className="cursor-pointer select-none px-4 py-2.5 font-medium text-muted-foreground hover:text-foreground">
                自定义报告提示词
              </summary>
              <pre className="overflow-x-auto whitespace-pre-wrap break-words px-4 py-3 font-mono text-xs leading-relaxed text-foreground/80">
                {workflow.report_prompt}
              </pre>
            </details>
          ) : null}
          {finalDoc ? (
            <WorkspacePanel title={finalDoc.title ?? "最终报告"} description={reportSourceLabel ?? undefined}>
              <MarkdownRenderer content={finalDoc.content} />
            </WorkspacePanel>
          ) : run.status === "completed" ? (
            <WorkspaceEmptyState icon={FileText} title="无报告文档" description="当前运行已完成，但没有生成最终报告。" />
          ) : (
            <WorkspaceEmptyState icon={FileText} title="运行完成后显示报告" description="当前运行仍在处理中，报告生成后会展示在这里。" />
          )}

          {attachments.length > 0 ? (
            <>
              <Separator />
              <div className="flex flex-col gap-3">
                <h2 className="text-base font-semibold">数据附件</h2>
                {attachments.map((doc) => (
                  <DataAttachmentViewer key={doc.id} doc={doc} sourceNameMap={sourceNameMap} />
                ))}
              </div>
            </>
          ) : null}
        </TabsContent>
      </Tabs>
    </WorkspaceShell>
  );
}
