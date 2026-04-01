"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { DagPreview } from "@/components/workflows/dag-preview";
import { MarkdownRenderer } from "@/components/reports/markdown-renderer";
import { DataAttachmentViewer } from "@/components/reports/data-attachment-viewer";
import { useRun, useRunSteps, useRunDocs } from "@/hooks/use-runs";
import { useWorkflow } from "@/hooks/use-workflows";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import type { WorkflowRunResponse } from "@/types/api";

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

export default function RunDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data: run, isLoading: runLoading } = useRun(id);
  const { data: steps } = useRunSteps(id);
  const { data: docs } = useRunDocs(id);
  const { data: workflow } = useWorkflow(run?.workflow_id ?? "");

  const stepStatuses = Object.fromEntries((steps ?? []).map((s) => [s.step_id, s.status]));

  const finalDoc = docs?.find((d) => d.doc_type === "markdown" || d.source_type === "workflow");
  const attachments = docs?.filter((d) => d !== finalDoc) ?? [];

  if (runLoading) {
    return (
      <div className="space-y-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!run) {
    return <div className="p-8 text-muted-foreground">运行记录不存在</div>;
  }

  return (
    <div className="max-w-4xl space-y-6 p-8">
      {/* 标题 */}
      <div className="flex items-center gap-3">
        <Link href="/runs">
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="font-mono text-xl font-bold">{run.id.slice(0, 12)}…</h1>
            <Badge variant={runStatusVariant(run.status)}>{runStatusLabel(run.status)}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            创建于 {formatDistanceToNow(new Date(run.created_at), { addSuffix: true, locale: zhCN })}
          </p>
        </div>
      </div>

      {/* DAG 快照 */}
      {workflow && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">执行 DAG — {workflow.name}</CardTitle>
          </CardHeader>
          <CardContent>
            <DagPreview steps={workflow.steps} stepStatuses={stepStatuses} />
          </CardContent>
        </Card>
      )}

      {/* Step 列表 */}
      {steps && steps.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Step 执行状态</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {steps.map((step) => (
                <div key={step.id} className="flex items-center justify-between border-b py-1.5 text-sm last:border-0">
                  <div className="flex items-center gap-3">
                    <span className="font-medium">{step.step_id}</span>
                    {step.work_mode && (
                      <Badge variant="outline" className="text-[10px]">
                        {step.work_mode}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {step.current_phase && <span className="text-xs text-muted-foreground">{step.current_phase}</span>}
                    <Badge
                      variant={stepStatusVariant(step.status)}
                      className="text-[10px]"
                    >
                      {stepStatusLabel(step.status)}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 失败原因 */}
      {run.status === "failed" && run.failure_reason && (
        <Card className="border-destructive">
          <CardHeader>
            <CardTitle className="text-base text-destructive">失败原因</CardTitle>
          </CardHeader>
          <CardContent>
            <pre className="text-sm whitespace-pre-wrap text-destructive">{run.failure_reason}</pre>
          </CardContent>
        </Card>
      )}

      <Separator />

      {/* 最终报告 */}
      {finalDoc ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{finalDoc.title ?? "最终报告"}</CardTitle>
          </CardHeader>
          <CardContent>
            <MarkdownRenderer content={finalDoc.content} />
          </CardContent>
        </Card>
      ) : run.status === "completed" ? (
        <div className="rounded-lg border py-6 text-center text-sm text-muted-foreground">无报告文档</div>
      ) : null}

      {/* 附件 */}
      {attachments.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold">数据附件</h2>
          {attachments.map((doc) => (
            <DataAttachmentViewer key={doc.id} doc={doc} />
          ))}
        </div>
      )}
    </div>
  );
}
