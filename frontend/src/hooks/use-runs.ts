import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type {
  ResultDocResponse,
  StepRunResponse,
  WorkflowRunCreate,
  WorkflowRunDetail,
  WorkflowRunResponse,
} from "@/types/api";

const RUNS_KEY = ["runs"] as const;

export function useRuns(options?: { limit?: number; offset?: number }) {
  const { limit = 20, offset = 0 } = options ?? {};
  return useQuery({
    queryKey: [...RUNS_KEY, { limit, offset }],
    queryFn: () =>
      apiClient.get<WorkflowRunResponse[]>(
        `/api/workflows/runs?limit=${limit}&offset=${offset}`
      ),
  });
}

export function useRun(id: string) {
  return useQuery({
    queryKey: [...RUNS_KEY, id],
    queryFn: () => apiClient.get<WorkflowRunDetail>(`/api/workflows/runs/${id}`),
    enabled: !!id,
  });
}

export function useRunSteps(runId: string) {
  return useQuery({
    queryKey: [...RUNS_KEY, runId, "steps"],
    queryFn: () => apiClient.get<StepRunResponse[]>(`/api/workflows/runs/${runId}/steps`),
    enabled: !!runId,
  });
}

export function useRunDocs(runId: string) {
  return useQuery({
    queryKey: [...RUNS_KEY, runId, "docs"],
    queryFn: () => apiClient.get<ResultDocResponse[]>(`/api/workflows/runs/${runId}/docs`),
    enabled: !!runId,
  });
}

export function useResultDoc(docId: string) {
  return useQuery({
    queryKey: ["result-docs", docId],
    queryFn: () => apiClient.get<ResultDocResponse>(`/api/result-docs/${docId}`),
    enabled: !!docId,
  });
}

export function useStartRun(workflowId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: WorkflowRunCreate) =>
      apiClient.post<{ workflow_run_id: string }>(`/api/workflows/${workflowId}/run`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: RUNS_KEY }),
  });
}

export function useCancelRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (runId: string) =>
      apiClient.post<{ status: string }>(`/api/workflows/runs/${runId}/cancel`),
    onSuccess: (_data, runId) => {
      qc.invalidateQueries({ queryKey: RUNS_KEY });
      qc.invalidateQueries({ queryKey: [...RUNS_KEY, runId] });
    },
  });
}
