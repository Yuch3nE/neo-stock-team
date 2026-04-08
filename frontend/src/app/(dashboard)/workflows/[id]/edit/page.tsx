"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { WorkflowForm } from "@/components/workflows/workflow-form";
import { useWorkflow, useUpdateWorkflow } from "@/hooks/use-workflows";
import { showErrorToast } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import type { WorkflowCreate } from "@/types/api";

export default function EditWorkflowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: workflow, isLoading } = useWorkflow(id);
  const updateWorkflow = useUpdateWorkflow(id);

  async function handleSubmit(data: WorkflowCreate) {
    try {
      await updateWorkflow.mutateAsync(data);
      toast.success("流程更新成功");
      router.push("/workflows");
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
      <h1 className="mb-6 text-2xl font-bold">编辑流程</h1>
      <WorkflowForm initial={workflow} onSubmit={handleSubmit} loading={updateWorkflow.isPending} submitLabel="更新" />
    </div>
  );
}
