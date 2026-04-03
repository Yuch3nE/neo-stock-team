import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiClient } from "@/lib/api-client";
import { streamGuidanceCopilot } from "@/lib/sse-client";
import type { AgentCreate, AgentResponse, AgentUpdate, GuidanceCopilotRequest, GuidanceCopilotStreamEvent } from "@/types/api";

const AGENTS_KEY = ["agents"] as const;

export function useAgents() {
  return useQuery({
    queryKey: AGENTS_KEY,
    queryFn: () => apiClient.get<AgentResponse[]>("/api/agents"),
  });
}

export function useAgent(id: string) {
  return useQuery({
    queryKey: [...AGENTS_KEY, id],
    queryFn: () => apiClient.get<AgentResponse>(`/api/agents/${id}`),
    enabled: !!id,
  });
}

export function useCreateAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AgentCreate) => apiClient.post<AgentResponse>("/api/agents", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: AGENTS_KEY }),
  });
}

export function useUpdateAgent(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AgentUpdate) => apiClient.put<AgentResponse>(`/api/agents/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: AGENTS_KEY });
      qc.invalidateQueries({ queryKey: [...AGENTS_KEY, id] });
    },
  });
}

export function useDeleteAgent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.del(`/api/agents/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: AGENTS_KEY }),
  });
}


export function useAgentGuidanceCopilot() {
  const [isStreaming, setIsStreaming] = useState(false);

  async function stream(
    body: GuidanceCopilotRequest,
    handlers: {
      onEvent: (event: GuidanceCopilotStreamEvent) => void;
    }
  ) {
    setIsStreaming(true);
    try {
      await streamGuidanceCopilot(body, {
        onEvent: handlers.onEvent,
      });
    } finally {
      setIsStreaming(false);
    }
  }

  return {
    isStreaming,
    stream,
  };
}
