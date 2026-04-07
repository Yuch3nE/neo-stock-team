import Link from "next/link";
import { Plus } from "lucide-react";

import { MCPJsonImportDialog } from "@/components/mcp-servers/mcp-json-import-dialog";
import { MCPServerList } from "@/components/mcp-servers/mcp-server-list";
import { Button } from "@/components/ui/button";

export default function MCPServersPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">工具服务</h1>
          <p className="mt-1 text-sm text-muted-foreground">接入外部工具和数据能力，供助手按需使用。</p>
        </div>
        <div className="flex items-center gap-2">
          <MCPJsonImportDialog />
          <Link href="/mcp-servers/new">
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              新建工具服务
            </Button>
          </Link>
        </div>
      </div>
      <MCPServerList />
    </div>
  );
}
