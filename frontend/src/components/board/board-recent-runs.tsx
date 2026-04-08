"use client";

import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ArrowUpRight, Clock3, History } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import type { WorkflowRunResponse } from "@/types/api";

interface BoardRecentRunsProps {
  runs: WorkflowRunResponse[];
  workflowNameMap: Record<string, string>;
  activeRunId?: string | null;
}

export function BoardRecentRuns({ runs, workflowNameMap, activeRunId }: BoardRecentRunsProps) {
  return (
    <Card className="border-border/60 bg-card/95 shadow-sm">
      <CardHeader className="border-b border-border/50">
        <div className="flex items-center gap-2 text-muted-foreground">
          <History className="h-4 w-4" />
          <CardTitle className="text-base">最近运行</CardTitle>
        </div>
        <CardDescription>快速查看最近 6 次执行和当前正在观察的运行。</CardDescription>
      </CardHeader>
      <CardContent className="pt-4">
        {runs.length === 0 ? (
          <Empty className="border border-dashed border-border/70 bg-muted/20">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <History className="size-4" />
              </EmptyMedia>
              <EmptyTitle>暂无运行记录</EmptyTitle>
              <EmptyDescription>启动一次 Workflow 后，这里会自动展示最近运行状态。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <div className="flex flex-col gap-3">
            {runs.slice(0, 6).map((run) => {
              const workflowName = workflowNameMap[run.workflow_id] ?? `${run.workflow_id.slice(0, 8)}…`;
              const isActive = activeRunId === run.id;

              return (
                <div
                  key={run.id}
                  className={cn(
                    "rounded-xl border px-4 py-3 transition-colors",
                    isActive ? "border-primary/40 bg-primary/[0.06]" : "border-border/60 bg-background/80"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs text-muted-foreground">{run.id.slice(0, 8)}…</span>
                        {isActive ? (
                          <Badge variant="outline" className="text-[10px]">
                            当前观察
                          </Badge>
                        ) : null}
                      </div>
                      <div className="mt-1 truncate text-sm font-medium">{workflowName}</div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Clock3 className="h-3.5 w-3.5" />
                        {formatDistanceToNow(new Date(run.created_at), {
                          addSuffix: true,
                          locale: zhCN,
                        })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Badge variant={runStatusVariant(run.status)}>{runStatusLabel(run.status)}</Badge>
                      <Link href={`/runs/${run.id}`}>
                        <Button variant="ghost" size="icon-sm" title="查看运行">
                          <ArrowUpRight className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
