"use client";

import Link from "next/link";
import { DatabaseZap, Pencil, Trash2 } from "lucide-react";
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
import { useCollectors, useDeleteCollector } from "@/hooks/use-collectors";
import { useLLMConfigs } from "@/hooks/use-llm-configs";

export function CollectorList() {
  const { data: collectors, isLoading } = useCollectors();
  const { data: llmConfigs } = useLLMConfigs();
  const deleteCollector = useDeleteCollector();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteCollector.mutateAsync(deleteTarget.id);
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

  if (!collectors?.length) {
    return (
      <Empty className="border border-dashed border-border/70 bg-muted/20 py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <DatabaseZap className="size-4" />
          </EmptyMedia>
          <EmptyTitle>暂无 Collector</EmptyTitle>
          <EmptyDescription>
            先新建一个前置数据采集器，再把它挂载到 Workflow。
            <Link href="/collectors/new" className="ml-1 text-primary underline underline-offset-4">
              新建第一个 Collector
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
              <TableHead>说明</TableHead>
              <TableHead>模型</TableHead>
              <TableHead>工具数</TableHead>
              <TableHead>专属工具数</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {collectors.map((collector) => (
              <TableRow key={collector.id}>
                <TableCell className="font-medium">{collector.name}</TableCell>
                <TableCell className="max-w-xs truncate text-muted-foreground">{collector.description ?? "—"}</TableCell>
                <TableCell>
                  {collector.model_config_json ? (
                    <Badge variant="secondary">
                      {collector.model_config_json.llm_config_id
                        ? llmConfigs?.find((config) => config.id === collector.model_config_json?.llm_config_id)?.name || "关联配置"
                        : collector.model_config_json.model || "默认模型"}
                    </Badge>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>{collector.tool_sources_json?.length ?? 0}</TableCell>
                <TableCell>{collector.exclusive_tool_sources_json?.length ?? 0}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Link href={`/collectors/${collector.id}/edit`}>
                      <Button size="icon-sm" variant="ghost" title="编辑">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget({ id: collector.id, name: collector.name })}
                      disabled={deleteCollector.isPending}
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
              即将删除 Collector「<span className="font-medium text-foreground">{deleteTarget?.name}</span>」，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-white hover:bg-destructive/90" disabled={deleteCollector.isPending}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
