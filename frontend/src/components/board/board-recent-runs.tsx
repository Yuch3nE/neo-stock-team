"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { ArrowUpRight, Clock3, History } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import type { WorkflowRunResponse } from "@/types/api";

interface BoardRecentRunsProps {
  runs: WorkflowRunResponse[];
  workflowNameMap: Record<string, string>;
  activeRunId?: string | null;
}

export function BoardRecentRuns({
  runs,
  workflowNameMap,
  activeRunId,
}: BoardRecentRunsProps) {
  return (
    <Card className="border-border/60 bg-card/95 shadow-sm">
      <CardHeader className="border-b border-border/50">
        <div className="flex items-center gap-2 text-muted-foreground">
          <History className="h-4 w-4" />
          <CardTitle className="text-base">最近运行</CardTitle>
        </div>
        <CardDescription>快速查看最近 6 次执行和当前正在观察的运行。</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 pt-4">
        {runs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/70 bg-muted/20 px-4 py-6 text-sm text-muted-foreground">
            暂无运行记录，启动一次 Workflow 后这里会自动出现。
          </div>
        ) : (
          runs.slice(0, 6).map((run) => {
            const workflowName =
              workflowNameMap[run.workflow_id] ?? `${run.workflow_id.slice(0, 8)}…`;
            const isActive = activeRunId === run.id;

            return (
              <div
                key={run.id}
                className={cn(
                  "rounded-xl border px-4 py-3 transition-colors",
                  isActive
                    ? "border-primary/40 bg-primary/[0.06]"
                    : "border-border/60 bg-background/80",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">
                        {run.id.slice(0, 8)}…
                      </span>
                      {isActive && (
                        <Badge variant="outline" className="text-[10px]">
                          当前观察
                        </Badge>
                      )}
                    </div>
                    <div className="truncate text-sm font-medium">{workflowName}</div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock3 className="h-3.5 w-3.5" />
                      {formatDistanceToNow(new Date(run.created_at), {
                        addSuffix: true,
                        locale: zhCN,
                      })}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Badge variant={runStatusVariant(run.status)}>
                      {runStatusLabel(run.status)}
                    </Badge>
                    <Link href={`/runs/${run.id}`}>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <ArrowUpRight className="h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
