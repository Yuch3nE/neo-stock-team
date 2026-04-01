"use client";

import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRuns } from "@/hooks/use-runs";
import { Eye } from "lucide-react";
import type { WorkflowRunResponse } from "@/types/api";

function statusVariant(status: WorkflowRunResponse["status"]) {
  switch (status) {
    case "completed":
      return "default";
    case "failed":
      return "destructive";
    case "running":
    case "pending":
      return "secondary";
    default:
      return "outline";
  }
}

export function RunHistoryList() {
  const { data: runs, isLoading } = useRuns();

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
    return (
      <div className="py-12 text-center text-muted-foreground">
        暂无运行记录
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>运行 ID</TableHead>
          <TableHead>状态</TableHead>
          <TableHead>当前 Step</TableHead>
          <TableHead>创建时间</TableHead>
          <TableHead className="text-right">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {runs.map((run) => (
          <TableRow key={run.id}>
            <TableCell className="font-mono text-xs">{run.id.slice(0, 8)}…</TableCell>
            <TableCell>
              <Badge variant={statusVariant(run.status)}>{run.status}</Badge>
            </TableCell>
            <TableCell className="text-muted-foreground text-sm">
              {run.current_step_id ?? "—"}
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">
              {formatDistanceToNow(new Date(run.created_at), { addSuffix: true, locale: zhCN })}
            </TableCell>
            <TableCell className="text-right">
              <Link href={`/runs/${run.id}`}>
                <Button size="icon" variant="ghost" className="h-8 w-8">
                  <Eye className="h-3.5 w-3.5" />
                </Button>
              </Link>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
