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
import { useDeleteMCPServer, useMCPServers } from "@/hooks/use-mcp-servers";

import { MCPServerTestDialog } from "./mcp-server-test-dialog";

export function MCPServerList() {
  const { data: servers, isLoading } = useMCPServers();
  const deleteServer = useDeleteMCPServer();
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [testTarget, setTestTarget] = useState<string | null>(null);

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      await deleteServer.mutateAsync(deleteTarget.id);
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

  if (!servers?.length) {
    return (
      <Empty className="border border-dashed border-border/70 bg-muted/20 py-12">
        <EmptyHeader>
          <EmptyMedia variant="icon">MCP</EmptyMedia>
          <EmptyTitle>暂无 MCP 服务</EmptyTitle>
          <EmptyDescription>
            先注册一个 MCP 服务，测试通过后再给 Agent 使用。
            <Link href="/mcp-servers/new" className="ml-1 text-primary underline underline-offset-4">
              立即新建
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
              <TableHead>传输方式</TableHead>
              <TableHead>已发现工具</TableHead>
              <TableHead>最近测试</TableHead>
              <TableHead>测试状态</TableHead>
              <TableHead>启用状态</TableHead>
              <TableHead className="text-right">操作</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {servers.map((server) => (
              <TableRow key={server.id}>
                <TableCell className="font-medium">{server.name}</TableCell>
                <TableCell>
                  <Badge variant="outline">{server.transport_type}</Badge>
                </TableCell>
                <TableCell>{server.discovered_tools?.length ?? 0}</TableCell>
                <TableCell className="text-muted-foreground">{server.last_tested_at ? new Date(server.last_tested_at).toLocaleString() : "—"}</TableCell>
                <TableCell>
                  {server.last_test_success === null ? (
                    <span className="text-sm text-muted-foreground">未测试</span>
                  ) : (
                    <Badge variant={server.last_test_success ? "default" : "destructive"}>{server.last_test_success ? "成功" : "失败"}</Badge>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={server.is_active ? "default" : "outline"}>{server.is_active ? "启用" : "停用"}</Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button size="icon-sm" variant="outline" onClick={() => setTestTarget(server.id)} title="测试并发现工具">
                      <Play className="h-3.5 w-3.5" />
                    </Button>
                    <Link href={`/mcp-servers/${server.id}/edit`}>
                      <Button size="icon-sm" variant="ghost" title="编辑">
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget({ id: server.id, name: server.name })}
                      disabled={deleteServer.isPending}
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
              即将删除 MCP 服务「<span className="font-medium text-foreground">{deleteTarget?.name}</span>」，此操作不可撤销。如果已有 Agent
              在使用该服务，删除会被拒绝。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-white hover:bg-destructive/90" disabled={deleteServer.isPending}>
              删除
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <MCPServerTestDialog serverId={testTarget} onClose={() => setTestTarget(null)} />
    </>
  );
}
