"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { MCPServerForm } from "@/components/mcp-servers/mcp-server-form";
import { Button } from "@/components/ui/button";
import { useCreateMCPServer } from "@/hooks/use-mcp-servers";
import type { MCPServerCreate, MCPServerUpdate } from "@/types/api";

export default function NewMCPServerPage() {
  const router = useRouter();
  const createServer = useCreateMCPServer();

  async function handleSubmit(data: MCPServerCreate | MCPServerUpdate) {
    try {
      await createServer.mutateAsync(data as MCPServerCreate);
      toast.success("创建 MCP 服务成功");
      router.push("/mcp-servers");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    }
  }

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center gap-4">
        <Link href="/mcp-servers">
          <Button variant="outline" size="icon">
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">新建 MCP 服务</h1>
      </div>
      <MCPServerForm onSubmit={handleSubmit} loading={createServer.isPending} submitLabel="创建" />
    </div>
  );
}
