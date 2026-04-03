"use client";

import { useEffect, useRef, useState } from "react";

import { AgentForm } from "@/components/agents/agent-form";
import { AgentGuidanceCopilot } from "@/components/agents/agent-guidance-copilot";
import type { AgentCreate, AgentResponse, GuidanceCopilotAgentContext } from "@/types/api";

interface AgentEditorWorkspaceProps {
  title: string;
  initial?: Partial<AgentResponse>;
  onSubmit: (data: AgentCreate) => Promise<void>;
  loading?: boolean;
  submitLabel: string;
}

function buildAgentContext(initial?: Partial<AgentResponse>): GuidanceCopilotAgentContext {
  return {
    name: initial?.name ?? "",
    role_description: initial?.role_description ?? "",
    system_prompt: initial?.system_prompt ?? "",
    guidance_prompt: initial?.guidance_prompt ?? "",
  };
}

export function AgentEditorWorkspace({ title, initial, onSubmit, loading, submitLabel }: AgentEditorWorkspaceProps) {
  const [guidancePromptDraft, setGuidancePromptDraft] = useState(initial?.guidance_prompt ?? "");
  const [agentContext, setAgentContext] = useState<GuidanceCopilotAgentContext>(buildAgentContext(initial));
  const hydratedAgentIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (initial?.id && hydratedAgentIdRef.current === initial.id) {
      return;
    }
    setGuidancePromptDraft(initial?.guidance_prompt ?? "");
    setAgentContext(buildAgentContext(initial));
    hydratedAgentIdRef.current = initial?.id ?? null;
  }, [initial]);

  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">{title}</h1>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(22rem,1fr)]">
        <AgentForm
          initial={initial}
          onSubmit={onSubmit}
          loading={loading}
          submitLabel={submitLabel}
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
