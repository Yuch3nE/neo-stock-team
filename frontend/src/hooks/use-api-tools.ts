import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client";
import type {
  APIToolCreate,
  APIToolDraftTestRequest,
  APIToolResponse,
  APIToolTestRequest,
  APIToolTestResult,
  APIToolUpdate,
} from "@/types/api";

const API_TOOLS_KEY = ["api-tools"] as const;

export function useAPITools() {
  return useQuery({
    queryKey: API_TOOLS_KEY,
    queryFn: () => apiClient.get<APIToolResponse[]>("/api/api-tools"),
  });
}

export function useAPITool(id: string) {
  return useQuery({
    queryKey: [...API_TOOLS_KEY, id],
    queryFn: () => apiClient.get<APIToolResponse>(`/api/api-tools/${id}`),
    enabled: !!id,
  });
}

export function useCreateAPITool() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: APIToolCreate) => apiClient.post<APIToolResponse>("/api/api-tools", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: API_TOOLS_KEY }),
  });
}

export function useUpdateAPITool(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: APIToolUpdate) => apiClient.put<APIToolResponse>(`/api/api-tools/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: API_TOOLS_KEY });
      qc.invalidateQueries({ queryKey: [...API_TOOLS_KEY, id] });
    },
  });
}

export function useDeleteAPITool() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.del(`/api/api-tools/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: API_TOOLS_KEY }),
  });
}

export function useTestAPITool(id: string) {
  return useMutation({
    mutationFn: (body: APIToolTestRequest) => apiClient.post<APIToolTestResult>(`/api/api-tools/${id}/test`, body),
  });
}

export function useTestDraftAPITool() {
  return useMutation({
    mutationFn: (body: APIToolDraftTestRequest) => apiClient.post<APIToolTestResult>("/api/api-tools/test-draft", body),
  });
}
