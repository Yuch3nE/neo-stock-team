import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkflowList } from "@/components/workflows/workflow-list";
import { ConfigImportDialog } from "@/components/workflows/config-import-dialog";

export default function WorkflowsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">流程</h1>
          <p className="mt-1 text-sm text-muted-foreground">编排任务步骤、协作顺序和运行方式。</p>
        </div>
        <div className="flex items-center gap-2">
          <ConfigImportDialog />
          <Link href="/workflows/new">
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              新建流程
            </Button>
          </Link>
        </div>
      </div>
      <WorkflowList />
    </div>
  );
}
