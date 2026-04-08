"use client";

import { use } from "react";
import { useRouter } from "next/navigation";
import { AgentEditorWorkspace } from "@/components/agents/agent-editor-workspace";
import { useAgent, useUpdateAgent } from "@/hooks/use-agents";
import { showErrorToast } from "@/lib/utils";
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
      toast.success("助手更新成功");
      router.push("/agents");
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

  return <AgentEditorWorkspace title="编辑助手" initial={agent} onSubmit={handleSubmit} loading={updateAgent.isPending} submitLabel="更新" />;
}
