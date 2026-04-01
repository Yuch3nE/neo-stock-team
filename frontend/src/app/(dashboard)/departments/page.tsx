import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DepartmentList } from "@/components/departments/department-list";

export default function DepartmentsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Department 管理</h1>
        <Link href="/departments/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            创建 Department
          </Button>
        </Link>
      </div>
      <DepartmentList />
    </div>
  );
}
