"use client";

import { useState } from "react";
import Link from "next/link";
import { Edit2, Play, Trash2 } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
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
import { useLLMConfigs, useDeleteLLMConfig } from "@/hooks/use-llm-configs";
import { toast } from "sonner";
import { ModelTestDialog } from "./model-test-dialog";

export function ModelList() {
  const { data: models, isLoading } = useLLMConfigs();
  const deleteModel = useDeleteLLMConfig();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [testTarget, setTestTarget] = useState<string | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteModel.mutateAsync(deleteTarget.id);
      toast.success("删除成功");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "删除失败");
    } finally {
      setDeleteTarget(null);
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

  if (!models?.length) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        暂无 Model 配置，
        <Link href="/models/new" className="text-primary hover:underline">
          立即新建
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="rounded-md border bg-card text-card-foreground shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>名称</TableHead>
              <TableHead>供应商</TableHead>
              <TableHead>模型 ID</TableHead>
              <TableHead>接口地址</TableHead>
              <TableHead>状态</TableHead>
              <TableHead>推理</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="font-medium">{m.name}</TableCell>
                <TableCell>
                  <Badge variant="outline">{m.provider}</Badge>
                </TableCell>
                <TableCell>{m.model}</TableCell>
                <TableCell className="max-w-[200px] truncate text-muted-foreground" title={m.base_url || ""}>
                  {m.base_url || "—"}
                </TableCell>
                <TableCell>
                  {m.is_active ? (
                    <Badge variant="secondary" className="bg-green-100 text-green-700 hover:bg-green-100/80 dark:bg-green-900 dark:text-green-300">
                      启用
                    </Badge>
                  ) : (
                    <Badge variant="secondary">禁用</Badge>
                  )}
                </TableCell>
                <TableCell>
                  {m.reasoning?.enabled ? (
                    <Badge
                      variant="secondary"
                      className="bg-purple-100 text-purple-700 hover:bg-purple-100/80 dark:bg-purple-900 dark:text-purple-300"
                    >
                      {m.reasoning.effort ?? "启用"}
                    </Badge>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="space-x-1 text-right">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-blue-600 hover:bg-blue-100 hover:text-blue-700 dark:hover:bg-blue-900"
                    onClick={() => setTestTarget(m.id)}
                    title="测试连接"
                  >
                    <Play className="h-4 w-4" />
                  </Button>
                  <Link href={`/models/${m.id}/edit`}>
                    <Button size="icon" variant="ghost" className="h-8 w-8" title="编辑">
                      <Edit2 className="h-4 w-4" />
                    </Button>
                  </Link>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    onClick={() => setDeleteTarget({ id: m.id, name: m.name })}
                    disabled={deleteModel.isPending}
                    title="删除"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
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
              即将删除模型配置「<span className="font-medium text-foreground">{deleteTarget?.name}</span>」，此操作不可撤销。如果已有 Agent
              在使用该模型，删除可能会被拒绝或导致错误。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-white hover:bg-destructive/90" disabled={deleteModel.isPending}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 测试弹窗 */}
      <ModelTestDialog configId={testTarget} onClose={() => setTestTarget(null)} />
    </>
  );
}
