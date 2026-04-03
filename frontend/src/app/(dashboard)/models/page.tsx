import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModelList } from "@/components/models/model-list";

export default function ModelsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">模型</h1>
          <p className="mt-1 text-sm text-muted-foreground">管理可用的大模型配置，供助手和流程复用。</p>
        </div>
        <Link href="/models/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            新建模型
          </Button>
        </Link>
      </div>
      <ModelList />
    </div>
  );
}
