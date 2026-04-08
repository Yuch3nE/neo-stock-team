import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { LLMConfigCreate, LLMConfigResponse, LLMConfigUpdate, LLMTestRequest, LLMTestResult } from "@/types/api";

const LLM_CONFIGS_KEY = ["llm-configs"] as const;

export function useLLMConfigs(provider?: string) {
  return useQuery({
    queryKey: [...LLM_CONFIGS_KEY, { provider }],
    queryFn: () => {
      const qs = provider ? `?provider=${encodeURIComponent(provider)}` : "";
      return apiClient.get<LLMConfigResponse[]>(`/api/llm-configs${qs}`);
    },
  });
}

export function useLLMConfig(id: string) {
  return useQuery({
    queryKey: [...LLM_CONFIGS_KEY, id],
    queryFn: () => apiClient.get<LLMConfigResponse>(`/api/llm-configs/${id}`),
    enabled: !!id,
  });
}

export function useCreateLLMConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LLMConfigCreate) => apiClient.post<LLMConfigResponse>("/api/llm-configs", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: LLM_CONFIGS_KEY }),
  });
}

export function useUpdateLLMConfig(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: LLMConfigUpdate) => apiClient.put<LLMConfigResponse>(`/api/llm-configs/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: LLM_CONFIGS_KEY });
      qc.invalidateQueries({ queryKey: [...LLM_CONFIGS_KEY, id] });
    },
  });
}

export function useDeleteLLMConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.del(`/api/llm-configs/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: LLM_CONFIGS_KEY }),
  });
}

export function useTestLLMConfig() {
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body?: LLMTestRequest }) => apiClient.post<LLMTestResult>(`/api/llm-configs/${id}/test`, body),
  });
}

export function useSetDefaultLLMConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post<LLMConfigResponse>(`/api/llm-configs/${id}/set-default`),
    onSuccess: () => qc.invalidateQueries({ queryKey: LLM_CONFIGS_KEY }),
  });
}
