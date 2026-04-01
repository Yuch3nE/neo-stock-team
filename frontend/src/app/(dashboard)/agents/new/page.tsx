"use client";

import { useRouter } from "next/navigation";
import { AgentForm } from "@/components/agents/agent-form";
import { useCreateAgent } from "@/hooks/use-agents";
import { toast } from "sonner";
import type { AgentCreate } from "@/types/api";

export default function NewAgentPage() {
  const router = useRouter();
  const createAgent = useCreateAgent();

  async function handleSubmit(data: AgentCreate) {
    try {
      await createAgent.mutateAsync(data);
      toast.success("Agent 创建成功");
      router.push("/agents");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "创建失败");
    }
  }

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">创建 Agent</h1>
      <AgentForm
        onSubmit={handleSubmit}
        loading={createAgent.isPending}
        submitLabel="创建"
      />
    </div>
  );
}
