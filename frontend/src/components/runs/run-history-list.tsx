"use client";

import Link from "next/link";
import { format, formatDistanceToNow, differenceInSeconds } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useRuns } from "@/hooks/use-runs";
import { useWorkflows } from "@/hooks/use-workflows";
import { runStatusLabel, runStatusVariant } from "@/lib/status";

function formatDuration(startedAt: string | null, endedAt: string | null): string | null {
  if (!startedAt || !endedAt) return null;
  const secs = differenceInSeconds(new Date(endedAt), new Date(startedAt));
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const remainSecs = secs % 60;
  if (mins < 60) return `${mins}m ${remainSecs}s`;
  const hrs = Math.floor(mins / 60);
  const remainMins = mins % 60;
  return `${hrs}h ${remainMins}m`;
}

export function RunHistoryList() {
  const { data: runs, isLoading } = useRuns();
  const { data: workflows } = useWorkflows();

  const workflowNameMap = Object.fromEntries((workflows ?? []).map((w) => [w.id, w.name]));

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (!runs?.length) {
    return <div className="py-12 text-center text-muted-foreground">还没有运行记录，先到实时看板或工作空间发起一次任务。</div>;
  }

  return (
    <div className="rounded-lg border bg-card text-card-foreground shadow-sm">
      <Table className="table-fixed">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[10%] pl-6">运行 ID</TableHead>
            <TableHead className="w-[38%]">工作流 / 输入</TableHead>
            <TableHead className="w-[12%]">状态</TableHead>
            <TableHead className="w-[16%]">耗时</TableHead>
            <TableHead className="w-[24%] pr-6">创建时间</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.map((run) => {
            const workflowName = workflowNameMap[run.workflow_id];
            const duration = formatDuration(run.started_at, run.ended_at);
            return (
              <TableRow key={run.id} className="group cursor-pointer">
                <TableCell className="pl-6">
                  <Link href={`/runs/${run.id}`}>
                    <code className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground group-hover:text-foreground transition-colors">
                      {run.id.slice(0, 8)}
                    </code>
                  </Link>
                </TableCell>
                <TableCell>
                  <Link href={`/runs/${run.id}`} className="block">
                    <span className="font-medium text-sm group-hover:text-primary transition-colors">
                      {workflowName ?? "未知工作流"}
                    </span>
                    {run.user_input ? (
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground" title={run.user_input}>
                        {run.user_input}
                      </span>
                    ) : null}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge variant={runStatusVariant(run.status)} className="text-[10px]">{runStatusLabel(run.status)}</Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground tabular-nums">
                  {duration ?? "—"}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground pr-6" title={format(new Date(run.created_at), "yyyy-MM-dd HH:mm:ss")}>
                  {formatDistanceToNow(new Date(run.created_at), { addSuffix: true, locale: zhCN })}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
