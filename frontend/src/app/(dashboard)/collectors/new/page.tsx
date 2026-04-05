"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { CollectorForm } from "@/components/collectors/collector-form";
import { useCreateCollector } from "@/hooks/use-collectors";
import type { CollectorCreate } from "@/types/api";

export default function NewCollectorPage() {
  const router = useRouter();
  const createCollector = useCreateCollector();

  async function handleSubmit(data: CollectorCreate) {
    try {
      await createCollector.mutateAsync(data);
      toast.success("Collector 创建成功");
      router.push("/collectors");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "创建失败");
    }
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">创建 Collector</h1>
      <CollectorForm onSubmit={handleSubmit} loading={createCollector.isPending} submitLabel="创建" />
    </div>
  );
}
