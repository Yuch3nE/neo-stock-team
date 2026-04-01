"use client";

import { useRouter } from "next/navigation";
import { DepartmentForm } from "@/components/departments/department-form";
import { useCreateDepartment } from "@/hooks/use-departments";
import { toast } from "sonner";
import type { DepartmentCreate } from "@/types/api";

export default function NewDepartmentPage() {
  const router = useRouter();
  const createDept = useCreateDepartment();

  async function handleSubmit(data: DepartmentCreate) {
    try {
      await createDept.mutateAsync(data);
      toast.success("Department 创建成功");
      router.push("/departments");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "创建失败");
    }
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">创建 Department</h1>
      <DepartmentForm onSubmit={handleSubmit} loading={createDept.isPending} submitLabel="创建" />
    </div>
  );
}
