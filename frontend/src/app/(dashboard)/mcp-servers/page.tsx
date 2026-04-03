import Link from "next/link";
import { Plus } from "lucide-react";

import { MCPServerList } from "@/components/mcp-servers/mcp-server-list";
import { Button } from "@/components/ui/button";

export default function MCPServersPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">MCP 管理</h1>
        <Link href="/mcp-servers/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            新建 MCP 服务
          </Button>
        </Link>
      </div>
      <MCPServerList />
    </div>
  );
}
