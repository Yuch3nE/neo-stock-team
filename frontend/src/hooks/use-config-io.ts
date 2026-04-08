import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";

export interface DryRunResult {
  status: "valid";
  mcp_servers: number;
  api_tools: number;
  agents: number;
  departments: number;
  collectors: number;
  workflow: boolean;
}

export interface ImportResult {
  mcp_servers: { id: string; action: string }[];
  api_tools: { id: string; action: string }[];
  agents: { id: string; action: string }[];
  departments: { id: string; action: string }[];
  collectors: { id: string; action: string }[];
  workflow: { id: string; action: string } | null;
}

export function useDryRunImport() {
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiClient.postFormData<DryRunResult>("/api/config/import?dry_run=true", fd);
    },
  });
}

export function useImportConfig() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData();
      fd.append("file", file);
      return apiClient.postFormData<ImportResult>("/api/config/import", fd);
    },
    onSuccess: () => {
      // 导入后刷新所有相关列表
      qc.invalidateQueries({ queryKey: ["workflows"] });
      qc.invalidateQueries({ queryKey: ["agents"] });
      qc.invalidateQueries({ queryKey: ["departments"] });
      qc.invalidateQueries({ queryKey: ["collectors"] });
    },
  });
}

export function useExportWorkflow() {
  return useMutation({
    mutationFn: async (workflowId: string) => {
      const params = new URLSearchParams({ scope: "workflow", id: workflowId });
      const { text, filename } = await apiClient.getRaw(`/api/config/export?${params}`);
      const blob = new Blob([text], { type: "text/yaml" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    },
  });
}
