"use client";

import { useRouter } from "next/navigation";
import { AgentEditorWorkspace } from "@/components/agents/agent-editor-workspace";
import { showErrorToast } from "@/lib/utils";
import { useCreateAgent } from "@/hooks/use-agents";
import { toast } from "sonner";
import type { AgentCreate } from "@/types/api";

export default function NewAgentPage() {
  const router = useRouter();
  const createAgent = useCreateAgent();

  async function handleSubmit(data: AgentCreate) {
    try {
      await createAgent.mutateAsync(data);
      toast.success("助手创建成功");
      router.push("/agents");
    } catch (err: unknown) {
      showErrorToast(err, "创建失败");
    }
  }

  return <AgentEditorWorkspace title="新建助手" onSubmit={handleSubmit} loading={createAgent.isPending} submitLabel="创建" />;
}
