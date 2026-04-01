"use client";

import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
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
import { useAgents, useDeleteAgent } from "@/hooks/use-agents";
import { toast } from "sonner";

export function AgentList() {
  const { data: agents, isLoading } = useAgents();
  const deleteAgent = useDeleteAgent();

  async function handleDelete(id: string, name: string) {
    if (!confirm(`确认删除 Agent「${name}」？`)) return;
    try {
      await deleteAgent.mutateAsync(id);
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

  if (!agents?.length) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        暂无 Agent，
        <Link href="/agents/new" className="text-primary hover:underline">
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
            <TableCell className="text-muted-foreground max-w-xs truncate">
              {agent.role_description ?? "—"}
            </TableCell>
            <TableCell>
              {agent.model_config_json ? (
                <Badge variant="secondary">
                  {agent.model_config_json.model}
                </Badge>
              ) : (
                "—"
              )}
            </TableCell>
            <TableCell>{agent.tool_sources_json?.length ?? 0}</TableCell>
            <TableCell className="text-right space-x-1">
              <Link href={`/agents/${agent.id}/edit`}>
                <Button size="icon" variant="ghost" className="h-8 w-8">
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-destructive hover:text-destructive"
                onClick={() => handleDelete(agent.id, agent.name)}
                disabled={deleteAgent.isPending}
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
