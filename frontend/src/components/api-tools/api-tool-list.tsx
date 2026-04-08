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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { useAPITools, useDeleteAPITool } from "@/hooks/use-api-tools";
import { showErrorToast } from "@/lib/utils";
import type { APIToolResponse } from "@/types/api";

import { APIToolTestDialog } from "./api-tool-test-dialog";

function formatTestTime(value: string | null): string {
  if (!value) return "还没有验证过";
  return new Date(value).toLocaleString();
}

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
      showErrorToast(error, "删除失败");
    } finally {
      setDeleteTarget(null);
    }
  }

  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-40 w-full rounded-xl" />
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
      <div className="flex flex-col gap-4">
        {tools.map((tool) => (
          <Card key={tool.id}>
            <CardHeader className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex min-w-0 flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-xl">{tool.name}</CardTitle>
                  <Badge variant="outline">{tool.method}</Badge>
                  <Badge variant={tool.is_active ? "default" : "outline"}>{tool.is_active ? "启用中" : "已停用"}</Badge>
                  {tool.last_test_success === null ? (
                    <Badge variant="outline">未验证</Badge>
                  ) : (
                    <Badge variant={tool.last_test_success ? "default" : "destructive"}>{tool.last_test_success ? "验证成功" : "验证失败"}</Badge>
                  )}
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium text-foreground">工具说明</p>
                  <p className="text-sm leading-6 text-muted-foreground">{tool.description}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 lg:justify-end">
                <Button variant="outline" size="sm" onClick={() => setTestTarget(tool)}>
                  <Play data-icon="inline-start" />
                  测试工具
                </Button>
                <Link href={`/api-tools/${tool.id}/edit`}>
                  <Button variant="secondary" size="sm">
                    <Edit2 data-icon="inline-start" />
                    编辑设置
                  </Button>
                </Link>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  onClick={() => setDeleteTarget({ id: tool.id, name: tool.name })}
                  disabled={deleteTool.isPending}
                >
                  <Trash2 data-icon="inline-start" />
                  删除工具
                </Button>
              </div>
            </CardHeader>

            <CardContent className="flex flex-col gap-4">
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(220px,0.6fr)_minmax(220px,0.6fr)]">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-sm font-medium text-foreground">请求地址</p>
                  <p className="truncate text-sm text-muted-foreground" title={tool.url}>
                    {tool.url}
                  </p>
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium text-foreground">最后一次验证</p>
                  <p className="text-sm text-muted-foreground">{formatTestTime(tool.last_tested_at)}</p>
                </div>

                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium text-foreground">结果用途</p>
                  <p className="text-sm text-muted-foreground">{tool.is_data_source ? `数据源 · ${tool.data_type ?? "json"}` : "普通工具能力"}</p>
                </div>
              </div>

              <Separator />

              <div className="grid gap-3 text-sm text-muted-foreground md:grid-cols-3">
                <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                  <p className="font-medium text-foreground">输入参数</p>
                  <p className="mt-1">{tool.input_params.length ? `${tool.input_params.length} 个参数` : "无需额外参数"}</p>
                </div>
                <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                  <p className="font-medium text-foreground">返回结果</p>
                  <p className="mt-1">{tool.output_params.length ? `${tool.output_params.length} 个关键字段` : "未补充返回字段说明"}</p>
                </div>
                <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                  <p className="font-medium text-foreground">调用示例</p>
                  <p className="mt-1">{tool.examples.length ? `${tool.examples.length} 条示例` : "还没有示例"}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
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
