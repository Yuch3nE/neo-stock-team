"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { CollectorForm } from "@/components/collectors/collector-form";
import { Skeleton } from "@/components/ui/skeleton";
import { useCollector, useUpdateCollector } from "@/hooks/use-collectors";
import { showErrorToast } from "@/lib/utils";
import type { CollectorCreate } from "@/types/api";

export default function EditCollectorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: collector, isLoading } = useCollector(id);
  const updateCollector = useUpdateCollector(id);

  async function handleSubmit(data: CollectorCreate) {
    try {
      await updateCollector.mutateAsync(data);
      toast.success("采集器更新成功");
      router.push("/collectors");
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
      <h1 className="mb-6 text-2xl font-bold">编辑采集器</h1>
      <CollectorForm initial={collector} onSubmit={handleSubmit} loading={updateCollector.isPending} submitLabel="更新" />
    </div>
  );
}
