import Link from "next/link";
import { Plus } from "lucide-react";

import { APIToolList } from "@/components/api-tools/api-tool-list";
import { Button } from "@/components/ui/button";

export default function APIToolsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">API 工具</h1>
          <p className="mt-1 text-sm text-muted-foreground">管理可复用的 HTTP API 工具，供助手按需调用。</p>
        </div>
        <Link href="/api-tools/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            新建 API 工具
          </Button>
        </Link>
      </div>
      <APIToolList />
    </div>
  );
}
