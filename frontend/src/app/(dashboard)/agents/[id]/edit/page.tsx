"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AgentForm } from "@/components/agents/agent-form";
import { AgentGuidanceCopilot } from "@/components/agents/agent-guidance-copilot";
import { useAgent, useUpdateAgent } from "@/hooks/use-agents";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import type { AgentCreate, GuidanceCopilotAgentContext } from "@/types/api";

export default function EditAgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { data: agent, isLoading } = useAgent(id);
  const updateAgent = useUpdateAgent(id);
  const [guidancePromptDraft, setGuidancePromptDraft] = useState("");
  const [agentContext, setAgentContext] = useState<GuidanceCopilotAgentContext>({
    name: "",
    role_description: "",
    system_prompt: "",
    guidance_prompt: "",
  });

  useEffect(() => {
    if (!agent) {
      return;
    }
    setGuidancePromptDraft(agent.guidance_prompt ?? "");
    setAgentContext({
      name: agent.name ?? "",
      role_description: agent.role_description ?? "",
      system_prompt: agent.system_prompt ?? "",
      guidance_prompt: agent.guidance_prompt ?? "",
    });
  }, [agent]);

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
      <div className="space-y-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-96 w-full max-w-2xl" />
      </div>
    );
  }

  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">编辑 Agent</h1>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <AgentForm
          initial={agent}
          onSubmit={handleSubmit}
          loading={updateAgent.isPending}
          submitLabel="更新"
          className="max-w-none"
          guidancePromptValue={guidancePromptDraft}
          onGuidancePromptChange={setGuidancePromptDraft}
          onContextChange={setAgentContext}
        />

        <div className="xl:sticky xl:top-8 xl:self-start">
          <AgentGuidanceCopilot agentContext={agentContext} onApplyDraft={setGuidancePromptDraft} />
        </div>
      </div>
    </div>
  );
}
