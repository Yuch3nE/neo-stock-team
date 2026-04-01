"use client";

import Link from "next/link";
import { Pencil, Play, Trash2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useWorkflows, useDeleteWorkflow } from "@/hooks/use-workflows";
import { toast } from "sonner";

export function WorkflowList() {
  const { data: workflows, isLoading } = useWorkflows();
  const deleteWorkflow = useDeleteWorkflow();

  async function handleDelete(id: string, name: string) {
    if (!confirm(`确认删除 Workflow「${name}」？`)) return;
    try {
      await deleteWorkflow.mutateAsync(id);
      toast.success("删除成功");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "删除失败");
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (!workflows?.length) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        暂无 Workflow，
        <Link href="/workflows/new" className="text-primary hover:underline">
          创建第一个
        </Link>
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>名称</TableHead>
          <TableHead>描述</TableHead>
          <TableHead>Steps</TableHead>
          <TableHead className="text-right">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {workflows.map((wf) => (
          <TableRow key={wf.id}>
            <TableCell className="font-medium">{wf.name}</TableCell>
            <TableCell className="text-muted-foreground max-w-xs truncate">
              {wf.description ?? "—"}
            </TableCell>
            <TableCell>
              <Badge variant="outline">{wf.steps.length} steps</Badge>
            </TableCell>
            <TableCell className="text-right space-x-1">
              <Link href={`/workflows/${wf.id}/run`}>
                <Button size="icon" variant="ghost" className="h-8 w-8 text-green-600">
                  <Play className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Link href={`/workflows/${wf.id}/edit`}>
                <Button size="icon" variant="ghost" className="h-8 w-8">
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-destructive hover:text-destructive"
                onClick={() => handleDelete(wf.id, wf.name)}
                disabled={deleteWorkflow.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
