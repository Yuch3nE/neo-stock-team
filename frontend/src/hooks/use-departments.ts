import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import type { DepartmentCreate, DepartmentResponse, DepartmentUpdate } from "@/types/api";

const DEPTS_KEY = ["departments"] as const;

export function useDepartments() {
  return useQuery({
    queryKey: DEPTS_KEY,
    queryFn: () => apiClient.get<DepartmentResponse[]>("/api/departments"),
  });
}

export function useDepartment(id: string) {
  return useQuery({
    queryKey: [...DEPTS_KEY, id],
    queryFn: () => apiClient.get<DepartmentResponse>(`/api/departments/${id}`),
    enabled: !!id,
  });
}

export function useCreateDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DepartmentCreate) => apiClient.post<DepartmentResponse>("/api/departments", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: DEPTS_KEY }),
  });
}

export function useUpdateDepartment(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: DepartmentUpdate) =>
      apiClient.put<DepartmentResponse>(`/api/departments/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: DEPTS_KEY });
      qc.invalidateQueries({ queryKey: [...DEPTS_KEY, id] });
    },
  });
}

export function useDeleteDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.del(`/api/departments/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: DEPTS_KEY }),
  });
}
