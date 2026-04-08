"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRuns } from "@/hooks/use-runs";
import { useWorkflows } from "@/hooks/use-workflows";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import { Eye } from "lucide-react";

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
    <div className="rounded-md border bg-card text-card-foreground shadow-sm">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>运行 ID</TableHead>
              <TableHead>流程</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>当前步骤</TableHead>
            <TableHead>创建时间</TableHead>
            <TableHead className="text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {runs.map((run) => (
            <TableRow key={run.id}>
              <TableCell className="font-mono text-xs">{run.id.slice(0, 8)}…</TableCell>
              <TableCell className="max-w-[160px] truncate text-sm">
                {workflowNameMap[run.workflow_id] ?? run.workflow_id.slice(0, 8) + "…"}
              </TableCell>
              <TableCell>
                <Badge variant={runStatusVariant(run.status)}>{runStatusLabel(run.status)}</Badge>
              </TableCell>
              <TableCell className="text-sm text-muted-foreground">{run.current_step_id ?? "—"}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {formatDistanceToNow(new Date(run.created_at), { addSuffix: true, locale: zhCN })}
              </TableCell>
              <TableCell className="text-right">
                <Link href={`/runs/${run.id}`}>
                  <Button size="icon" variant="ghost" className="h-8 w-8" title="查看详情">
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
