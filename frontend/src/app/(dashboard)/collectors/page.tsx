import Link from "next/link";
import { Plus } from "lucide-react";

import { CollectorList } from "@/components/collectors/collector-list";
import { Button } from "@/components/ui/button";

export default function CollectorsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Collectors</h1>
          <p className="mt-1 text-sm text-muted-foreground">管理 Workflow 前置数据采集器及其工具范围。</p>
        </div>
        <Link href="/collectors/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            新建 Collector
          </Button>
        </Link>
      </div>
      <CollectorList />
    </div>
  );
}
