import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type {
  WorkflowCreate,
  WorkflowResponse,
  WorkflowTopology,
  WorkflowUpdate,
} from "@/types/api";

const WF_KEY = ["workflows"] as const;

export function useWorkflows() {
  return useQuery({
    queryKey: WF_KEY,
    queryFn: () => apiClient.get<WorkflowResponse[]>("/api/workflows"),
  });
}

export function useWorkflow(id: string) {
  return useQuery({
    queryKey: [...WF_KEY, id],
    queryFn: () => apiClient.get<WorkflowResponse>(`/api/workflows/${id}`),
    enabled: !!id,
  });
}

export function useWorkflowTopology(id: string) {
  return useQuery({
    queryKey: [...WF_KEY, id, "topology"],
    queryFn: () => apiClient.get<WorkflowTopology>(`/api/workflows/${id}/topology`),
    enabled: !!id,
  });
}

export function useCreateWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: WorkflowCreate) => apiClient.post<WorkflowResponse>("/api/workflows", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: WF_KEY }),
  });
}

export function useUpdateWorkflow(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: WorkflowUpdate) =>
      apiClient.put<WorkflowResponse>(`/api/workflows/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: WF_KEY });
      qc.invalidateQueries({ queryKey: [...WF_KEY, id] });
    },
  });
}

export function useDeleteWorkflow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.del(`/api/workflows/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: WF_KEY }),
  });
}
