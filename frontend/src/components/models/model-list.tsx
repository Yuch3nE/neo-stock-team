"use client";

import { Cpu, Edit2, Play, Star, Trash2 } from "lucide-react";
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
import { useDeleteLLMConfig, useLLMConfigs, useSetDefaultLLMConfig } from "@/hooks/use-llm-configs";

import { ProviderBadge } from "./provider-badge";
import { ModelTestDialog } from "./model-test-dialog";

export function ModelList() {
  const { data: models, isLoading } = useLLMConfigs();
  const deleteModel = useDeleteLLMConfig();
  const setDefault = useSetDefaultLLMConfig();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [testTarget, setTestTarget] = useState<string | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteModel.mutateAsync(deleteTarget.id);
      toast.success("删除成功");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "删除失败");
    } finally {
      setDeleteTarget(null);
    }
  }

  async function handleSetDefault(id: string, name: string) {
    try {
      await setDefault.mutateAsync(id);
      toast.success(`已将「${name}」设为默认模型`);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "设置失败");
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

  if (!models?.length) {
    return (
      <Empty className="border border-dashed border-border/70 bg-muted/20 py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Cpu className="size-4" />
          </EmptyMedia>
          <EmptyTitle>暂无模型</EmptyTitle>
          <EmptyDescription>
            先添加一个模型，后续助手和流程才能直接复用。
            <Link href="/models/new" className="ml-1 text-primary underline underline-offset-4">
              新建第一个模型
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
              <TableHead>模型提供方</TableHead>
              <TableHead>模型标识</TableHead>
              <TableHead>服务地址</TableHead>
              <TableHead>启用状态</TableHead>
              <TableHead>推理模式</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.map((model) => (
              <TableRow key={model.id}>
                <TableCell className="font-medium">
                  <div className="flex items-center gap-2">
                    {model.name}
                    {model.is_default && (
                      <Badge variant="secondary" className="text-[10px]">
                        默认
                      </Badge>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <ProviderBadge provider={model.provider} />
                </TableCell>
                <TableCell>{model.model}</TableCell>
                <TableCell className="max-w-[200px] truncate text-muted-foreground" title={model.base_url || ""}>
                  {model.base_url || "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={model.is_active ? "default" : "outline"}>{model.is_active ? "启用" : "禁用"}</Badge>
                </TableCell>
                <TableCell>
                  {model.reasoning?.enabled ? (
                    <Badge variant="secondary">{model.reasoning.effort ?? "启用"}</Badge>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      size="icon-sm"
                      variant={model.is_default ? "default" : "outline"}
                      onClick={() => handleSetDefault(model.id, model.name)}
                      disabled={model.is_default || setDefault.isPending}
                      title={model.is_default ? "当前默认模型" : "设为默认模型"}
                    >
                      <Star className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon-sm" variant="outline" onClick={() => setTestTarget(model.id)} title="测试连接">
                      <Play className="h-3.5 w-3.5" />
                    </Button>
                    <Link href={`/models/${model.id}/edit`}>
                      <Button size="icon-sm" variant="ghost" title="编辑">
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget({ id: model.id, name: model.name })}
                      disabled={deleteModel.isPending}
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
              即将删除模型「<span className="font-medium text-foreground">{deleteTarget?.name}</span>」，此操作不可撤销。如果已有助手在使用该模型，删除可能会被拒绝或导致错误。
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

      <ModelTestDialog configId={testTarget} onClose={() => setTestTarget(null)} />
    </>
  );
}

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
import { useDeleteLLMConfig, useLLMConfigs } from "@/hooks/use-llm-configs";

import { ProviderBadge } from "./provider-badge";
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

  if (!models?.length) {
    return (
      <Empty className="border border-dashed border-border/70 bg-muted/20 py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Cpu className="size-4" />
          </EmptyMedia>
          <EmptyTitle>暂无模型</EmptyTitle>
          <EmptyDescription>
            先添加一个模型，后续助手和流程才能直接复用。
            <Link href="/models/new" className="ml-1 text-primary underline underline-offset-4">
              新建第一个模型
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
              <TableHead>模型提供方</TableHead>
              <TableHead>模型标识</TableHead>
              <TableHead>服务地址</TableHead>
              <TableHead>启用状态</TableHead>
              <TableHead>推理模式</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {models.map((model) => (
              <TableRow key={model.id}>
                <TableCell className="font-medium">{model.name}</TableCell>
                <TableCell>
                  <ProviderBadge provider={model.provider} />
                </TableCell>
                <TableCell>{model.model}</TableCell>
                <TableCell className="max-w-[200px] truncate text-muted-foreground" title={model.base_url || ""}>
                  {model.base_url || "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={model.is_active ? "default" : "outline"}>{model.is_active ? "启用" : "禁用"}</Badge>
                </TableCell>
                <TableCell>
                  {model.reasoning?.enabled ? (
                    <Badge variant="secondary">{model.reasoning.effort ?? "启用"}</Badge>
                  ) : (
                    <span className="text-sm text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="outline" onClick={() => setTestTarget(model.id)} title="测试连接">
                      <Play className="h-3.5 w-3.5" />
                    </Button>
                    <Link href={`/models/${model.id}/edit`}>
                      <Button size="icon-sm" variant="ghost" title="编辑">
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget({ id: model.id, name: model.name })}
                      disabled={deleteModel.isPending}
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
              即将删除模型「<span className="font-medium text-foreground">{deleteTarget?.name}</span>」，此操作不可撤销。如果已有助手在使用该模型，删除可能会被拒绝或导致错误。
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

      <ModelTestDialog configId={testTarget} onClose={() => setTestTarget(null)} />
    </>
  );
}
