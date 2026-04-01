import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkflowList } from "@/components/workflows/workflow-list";

export default function WorkflowsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Workflow 管理</h1>
        <Link href="/workflows/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            创建 Workflow
          </Button>
        </Link>
      </div>
      <WorkflowList />
    </div>
  );
}
