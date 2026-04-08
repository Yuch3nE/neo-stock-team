"use client";

import { useRouter } from "next/navigation";
import { WorkflowForm } from "@/components/workflows/workflow-form";
import { showErrorToast } from "@/lib/utils";
import { useCreateWorkflow } from "@/hooks/use-workflows";
import { toast } from "sonner";
import type { WorkflowCreate } from "@/types/api";

export default function NewWorkflowPage() {
  const router = useRouter();
  const createWorkflow = useCreateWorkflow();

  async function handleSubmit(data: WorkflowCreate) {
    try {
      await createWorkflow.mutateAsync(data);
      toast.success("流程创建成功");
      router.push("/workflows");
    } catch (err: unknown) {
      showErrorToast(err, "创建失败");
    }
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">新建流程</h1>
      <WorkflowForm onSubmit={handleSubmit} loading={createWorkflow.isPending} submitLabel="创建" />
    </div>
  );
}
