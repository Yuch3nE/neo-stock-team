import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client";
import type { CollectorCreate, CollectorResponse, CollectorUpdate } from "@/types/api";

const COLLECTORS_KEY = ["collectors"] as const;

export function useCollectors() {
  return useQuery({
    queryKey: COLLECTORS_KEY,
    queryFn: () => apiClient.get<CollectorResponse[]>("/api/collectors"),
  });
}

export function useCollector(id: string) {
  return useQuery({
    queryKey: [...COLLECTORS_KEY, id],
    queryFn: () => apiClient.get<CollectorResponse>(`/api/collectors/${id}`),
    enabled: !!id,
  });
}

export function useCreateCollector() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CollectorCreate) => apiClient.post<CollectorResponse>("/api/collectors", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: COLLECTORS_KEY }),
  });
}

export function useUpdateCollector(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CollectorUpdate) => apiClient.put<CollectorResponse>(`/api/collectors/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: COLLECTORS_KEY });
      qc.invalidateQueries({ queryKey: [...COLLECTORS_KEY, id] });
    },
  });
}

export function useDeleteCollector() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.del(`/api/collectors/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: COLLECTORS_KEY }),
  });
}
