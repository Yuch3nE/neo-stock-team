"use client";

import { use, useEffect } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { MCPServerForm } from "@/components/mcp-servers/mcp-server-form";
import { Button } from "@/components/ui/button";
import { useMCPServer, useUpdateMCPServer } from "@/hooks/use-mcp-servers";
import { showErrorToast } from "@/lib/utils";
import type { MCPServerCreate, MCPServerUpdate } from "@/types/api";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function EditMCPServerPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const { data: initialData, isLoading, error } = useMCPServer(id);
  const updateServer = useUpdateMCPServer(id);

  useEffect(() => {
    if (error) {
      showErrorToast(error, "加载工具服务失败");
      router.replace("/mcp-servers");
    }
  }, [error, router]);

  async function handleSubmit(data: MCPServerCreate | MCPServerUpdate) {
    try {
      await updateServer.mutateAsync(data as MCPServerUpdate);
      toast.success("工具服务更新成功");
      router.push("/mcp-servers");
    } catch (error: unknown) {
      showErrorToast(error, "更新失败");
    }
  }

  if (isLoading) {
    return <div className="animate-pulse p-8 text-muted-foreground">加载中...</div>;
  }

  if (!initialData) return null;

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center gap-4">
        <Link href="/mcp-servers">
          <Button variant="outline" size="icon" title="返回">
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">编辑工具服务</h1>
      </div>
      <MCPServerForm initial={initialData} onSubmit={handleSubmit} loading={updateServer.isPending} submitLabel="保存更新" />
    </div>
  );
}
