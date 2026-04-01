"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { AgentForm } from "@/components/agents/agent-form";
import { useAgent, useUpdateAgent } from "@/hooks/use-agents";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import type { AgentCreate } from "@/types/api";

export default function EditAgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: agent, isLoading } = useAgent(id);
  const updateAgent = useUpdateAgent(id);

  async function handleSubmit(data: AgentCreate) {
    try {
      await updateAgent.mutateAsync(data);
      toast.success("Agent 更新成功");
      router.push("/agents");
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
      <h1 className="text-2xl font-bold mb-6">编辑 Agent</h1>
      <AgentForm
        initial={agent}
        onSubmit={handleSubmit}
        loading={updateAgent.isPending}
        submitLabel="更新"
      />
    </div>
  );
}
