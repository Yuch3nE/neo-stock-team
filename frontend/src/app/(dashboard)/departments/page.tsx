import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DepartmentList } from "@/components/departments/department-list";

export default function DepartmentsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">协作小组</h1>
          <p className="mt-1 text-sm text-muted-foreground">把多个助手组织成一个可复用的协作单元。</p>
        </div>
        <Link href="/departments/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            新建协作小组
          </Button>
        </Link>
      </div>
      <DepartmentList />
    </div>
  );
}
