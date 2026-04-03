import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiClient } from "@/lib/api-client";
import type {
  MCPServerCreate,
  MCPServerResponse,
  MCPServerTestResult,
  MCPServerUpdate,
  MCPToolInvokeRequest,
  MCPToolInvokeResult,
} from "@/types/api";

const MCP_SERVERS_KEY = ["mcp-servers"] as const;

export function useMCPServers() {
  return useQuery({
    queryKey: MCP_SERVERS_KEY,
    queryFn: () => apiClient.get<MCPServerResponse[]>("/api/mcp-servers"),
  });
}

export function useMCPServer(id: string) {
  return useQuery({
    queryKey: [...MCP_SERVERS_KEY, id],
    queryFn: () => apiClient.get<MCPServerResponse>(`/api/mcp-servers/${id}`),
    enabled: !!id,
  });
}

export function useCreateMCPServer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: MCPServerCreate) => apiClient.post<MCPServerResponse>("/api/mcp-servers", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: MCP_SERVERS_KEY }),
  });
}

export function useUpdateMCPServer(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: MCPServerUpdate) => apiClient.put<MCPServerResponse>(`/api/mcp-servers/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: MCP_SERVERS_KEY });
      qc.invalidateQueries({ queryKey: [...MCP_SERVERS_KEY, id] });
    },
  });
}

export function useDeleteMCPServer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.del(`/api/mcp-servers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: MCP_SERVERS_KEY }),
  });
}

export function useTestMCPServer(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.post<MCPServerTestResult>(`/api/mcp-servers/${id}/test`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: MCP_SERVERS_KEY });
      qc.invalidateQueries({ queryKey: [...MCP_SERVERS_KEY, id] });
    },
  });
}

export function useInvokeMCPTool(id: string, toolName: string) {
  return useMutation({
    mutationFn: (body: MCPToolInvokeRequest) =>
      apiClient.post<MCPToolInvokeResult>(`/api/mcp-servers/${id}/tools/${encodeURIComponent(toolName)}/invoke`, body),
  });
}
