"use client";

import { Bot, Pencil, Trash2 } from "lucide-react";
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
import { useAgents, useDeleteAgent } from "@/hooks/use-agents";
import { useLLMConfigs } from "@/hooks/use-llm-configs";

export function AgentList() {
  const { data: agents, isLoading } = useAgents();
  const { data: llmConfigs } = useLLMConfigs();
  const deleteAgent = useDeleteAgent();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteAgent.mutateAsync(deleteTarget.id);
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

  if (!agents?.length) {
    return (
      <Empty className="border border-dashed border-border/70 bg-muted/20 py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Bot className="size-4" />
          </EmptyMedia>
          <EmptyTitle>暂无 Agent</EmptyTitle>
          <EmptyDescription>
            先创建一个 Agent，后续才能把它们编进 Department 或 Workflow。
            <Link href="/agents/new" className="ml-1 text-primary underline underline-offset-4">
              创建第一个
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
              <TableHead>角色描述</TableHead>
              <TableHead>模型</TableHead>
              <TableHead>工具数</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {agents.map((agent) => (
              <TableRow key={agent.id}>
                <TableCell className="font-medium">{agent.name}</TableCell>
                <TableCell className="max-w-xs truncate text-muted-foreground">{agent.role_description ?? "—"}</TableCell>
                <TableCell>
                  {agent.model_config_json ? (
                    <Badge variant="secondary">
                      {agent.model_config_json.llm_config_id
                        ? llmConfigs?.find((config) => config.id === agent.model_config_json?.llm_config_id)?.name || "关联配置"
                        : agent.model_config_json.model || "默认模型"}
                    </Badge>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>{agent.tool_sources_json?.length ?? 0}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Link href={`/agents/${agent.id}/edit`}>
                      <Button size="icon-sm" variant="ghost" title="编辑">
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget({ id: agent.id, name: agent.name })}
                      disabled={deleteAgent.isPending}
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
              即将删除 Agent「<span className="font-medium text-foreground">{deleteTarget?.name}</span>」，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-white hover:bg-destructive/90" disabled={deleteAgent.isPending}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
