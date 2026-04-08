"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { CollectorForm } from "@/components/collectors/collector-form";
import { showErrorToast } from "@/lib/utils";
import { useCreateCollector } from "@/hooks/use-collectors";
import type { CollectorCreate } from "@/types/api";

export default function NewCollectorPage() {
  const router = useRouter();
  const createCollector = useCreateCollector();

  async function handleSubmit(data: CollectorCreate) {
    try {
      await createCollector.mutateAsync(data);
      toast.success("采集器创建成功");
      router.push("/collectors");
    } catch (err: unknown) {
      showErrorToast(err, "创建失败");
    }
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">新建采集器</h1>
      <CollectorForm onSubmit={handleSubmit} loading={createCollector.isPending} submitLabel="创建" />
    </div>
  );
}
