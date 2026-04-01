"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { DepartmentForm } from "@/components/departments/department-form";
import { useDepartment, useUpdateDepartment } from "@/hooks/use-departments";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import type { DepartmentCreate } from "@/types/api";

export default function EditDepartmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: dept, isLoading } = useDepartment(id);
  const updateDept = useUpdateDepartment(id);

  async function handleSubmit(data: DepartmentCreate) {
    try {
      await updateDept.mutateAsync(data);
      toast.success("Department 更新成功");
      router.push("/departments");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "更新失败");
    }
  }

  if (isLoading) {
    return (
      <div className="p-8 space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96 w-full max-w-2xl" />
      </div>
    );
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">编辑 Department</h1>
      <DepartmentForm
        initial={dept}
        onSubmit={handleSubmit}
        loading={updateDept.isPending}
        submitLabel="更新"
      />
    </div>
  );
}
