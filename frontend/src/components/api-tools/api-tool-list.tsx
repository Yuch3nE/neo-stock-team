"use client";

import { Edit2, Play, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAPITools, useDeleteAPITool } from "@/hooks/use-api-tools";
import type { APIToolResponse } from "@/types/api";

import { APIToolTestDialog } from "./api-tool-test-dialog";

export function APIToolList() {
  const { data: tools, isLoading } = useAPITools();
  const deleteTool = useDeleteAPITool();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [testTarget, setTestTarget] = useState<APIToolResponse | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteTool.mutateAsync(deleteTarget.id);
      toast.success("删除成功");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteTarget(null);
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (!tools?.length) {
    return (
      <Empty className="border border-dashed border-border/70 bg-muted/20 py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">API</EmptyMedia>
          <EmptyTitle>暂无 API 工具</EmptyTitle>
          <EmptyDescription>
            先创建一个 API 工具，把外部 HTTP 能力接进系统。
            <Link href="/api-tools/new" className="ml-1 text-primary underline underline-offset-4">
              新建第一个 API 工具
            </Link>
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <>
      <div className="rounded-md border bg-card text-card-foreground shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>方法</TableHead>
              <TableHead>URL</TableHead>
              <TableHead>最近测试</TableHead>
              <TableHead>测试状态</TableHead>
              <TableHead>启用状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tools.map((tool) => (
              <TableRow key={tool.id}>
                <TableCell className="font-medium">{tool.name}</TableCell>
                <TableCell>
                  <Badge variant="outline">{tool.method}</Badge>
                </TableCell>
                <TableCell className="max-w-[320px] truncate text-muted-foreground" title={tool.url}>
                  {tool.url}
                </TableCell>
                <TableCell className="text-muted-foreground">{tool.last_tested_at ? new Date(tool.last_tested_at).toLocaleString() : "—"}</TableCell>
                <TableCell>
                  {tool.last_test_success === null ? (
                    <span className="text-sm text-muted-foreground">未测试</span>
                  ) : (
                    <Badge variant={tool.last_test_success ? "default" : "destructive"}>{tool.last_test_success ? "成功" : "失败"}</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={tool.is_active ? "default" : "outline"}>{tool.is_active ? "启用" : "停用"}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="outline" onClick={() => setTestTarget(tool)} title="测试">
                      <Play className="h-3.5 w-3.5" />
                    </Button>
                    <Link href={`/api-tools/${tool.id}/edit`}>
                      <Button size="icon-sm" variant="ghost" title="编辑">
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget({ id: tool.id, name: tool.name })}
                      disabled={deleteTool.isPending}
                      title="删除"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除</AlertDialogTitle>
            <AlertDialogDescription>
              即将删除 API 工具「<span className="font-medium text-foreground">{deleteTarget?.name}</span>」，此操作不可撤销。如果已有助手在使用该工具，删除会被拒绝。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-white hover:bg-destructive/90" disabled={deleteTool.isPending}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <APIToolTestDialog tool={testTarget} onClose={() => setTestTarget(null)} />
    </>
  );
}
