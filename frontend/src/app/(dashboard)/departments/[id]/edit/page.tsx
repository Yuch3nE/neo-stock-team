"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { DepartmentForm } from "@/components/departments/department-form";
import { useDepartment, useUpdateDepartment } from "@/hooks/use-departments";
import { showErrorToast } from "@/lib/utils";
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
      toast.success("协作小组更新成功");
      router.push("/departments");
    } catch (err: unknown) {
      showErrorToast(err, "更新失败");
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96 w-full max-w-3xl" />
      </div>
    );
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">编辑协作小组</h1>
      <DepartmentForm initial={dept} onSubmit={handleSubmit} loading={updateDept.isPending} submitLabel="更新" />
    </div>
  );
}
