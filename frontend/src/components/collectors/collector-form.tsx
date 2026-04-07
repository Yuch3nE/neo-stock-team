"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAPITools } from "@/hooks/use-api-tools";
import { useLLMConfigs } from "@/hooks/use-llm-configs";
import { useMCPServers } from "@/hooks/use-mcp-servers";
import type { APIToolSource, CollectorCreate, CollectorResponse, LocalToolSource, MCPServerSource, ToolSource } from "@/types/api";

interface CollectorFormProps {
  initial?: Partial<CollectorResponse>;
  onSubmit: (data: CollectorCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const LOCAL_TOOLS = [
  {
    name: "search_stock_info",
    label: "股票基础信息",
    description: "搜索股票名称、行业、市值和估值等基础信息。",
  },
  {
    name: "get_financial_data",
    label: "财务数据",
    description: "抓取近年财务数据，供后续分析节点直接消费。",
  },
] as const;

interface MCPSelectionState {
  serverId: string;
  useAllTools: boolean;
  selectedTools: string[];
  exclusiveWholeServer: boolean;
  exclusiveTools: string[];
}

function getToolSourceKey(source: ToolSource): string {
  if (source.type === "local") return `local:${source.name}`;
  if (source.type === "api") return `api:${source.api_tool_id}`;
  if (source.type === "mcp") {
    const identity = source.mcp_server_id ?? source.uri ?? "unknown";
    const toolPart = source.tools?.join(",") ?? "*";
    return `mcp:${identity}:${toolPart}`;
  }
  return `skill:${source.skill_id}`;
}

export function CollectorForm({ initial, onSubmit, loading, submitLabel = "保存" }: CollectorFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [guidancePrompt, setGuidancePrompt] = useState(initial?.guidance_prompt ?? "");
  const [llmConfigId, setLlmConfigId] = useState<string>(initial?.model_config_json?.llm_config_id ?? "");
  const [selectedLocalTools, setSelectedLocalTools] = useState<string[]>(
    initial?.tool_sources_json?.filter((tool): tool is LocalToolSource => tool.type === "local").map((tool) => tool.name) ?? []
  );
  const [selectedMcpServers, setSelectedMcpServers] = useState<MCPSelectionState[]>(
    initial?.tool_sources_json
      ?.filter((tool): tool is MCPServerSource => tool.type === "mcp" && !!tool.mcp_server_id)
      .map((tool) => {
        const exclSources = (initial?.exclusive_tool_sources_json ?? [])
          .filter((ex): ex is MCPServerSource => ex.type === "mcp" && ex.mcp_server_id === tool.mcp_server_id);
        return {
          serverId: tool.mcp_server_id!,
          useAllTools: tool.tools == null,
          selectedTools: tool.tools ?? [],
          exclusiveWholeServer: exclSources.some((ex) => !ex.tools),
          exclusiveTools: exclSources.flatMap((ex) => ex.tools ?? []),
        };
      }) ?? []
  );
  const [selectedApiTools, setSelectedApiTools] = useState<string[]>(
    initial?.tool_sources_json?.filter((tool): tool is APIToolSource => tool.type === "api").map((tool) => tool.api_tool_id) ?? []
  );
  const [exclusiveKeys, setExclusiveKeys] = useState<string[]>(
    initial?.exclusive_tool_sources_json
      ?.filter((tool) => tool.type !== "mcp")
      .map((tool) => getToolSourceKey(tool)) ?? []
  );

  const { data: llmConfigs, isLoading: isLlmConfigsLoading } = useLLMConfigs();
  const { data: mcpServers, isLoading: isMcpServersLoading } = useMCPServers();
  const { data: apiTools, isLoading: isApiToolsLoading } = useAPITools();

  const toolSources = useMemo<ToolSource[]>(() => {
    const localSources: ToolSource[] = selectedLocalTools.map((toolName) => ({ type: "local", name: toolName }));
    const mcpSources: ToolSource[] = selectedMcpServers.map((item) => ({
      type: "mcp",
      mcp_server_id: item.serverId,
      tools: item.useAllTools ? undefined : item.selectedTools,
    }));
    const apiSources: ToolSource[] = selectedApiTools.map((toolId) => ({ type: "api", api_tool_id: toolId }));
    return [...localSources, ...mcpSources, ...apiSources];
  }, [selectedApiTools, selectedLocalTools, selectedMcpServers]);

  function toggleLocalTool(toolName: string) {
    setSelectedLocalTools((prev) => (prev.includes(toolName) ? prev.filter((item) => item !== toolName) : [...prev, toolName]));
  }

  function toggleMcpServer(serverId: string) {
    setSelectedMcpServers((prev) => {
      const exists = prev.some((item) => item.serverId === serverId);
      if (exists) {
        return prev.filter((item) => item.serverId !== serverId);
      }
      return [...prev, { serverId, useAllTools: true, selectedTools: [], exclusiveWholeServer: false, exclusiveTools: [] }];
    });
  }

  function setMcpMode(serverId: string, useAllTools: boolean) {
    setSelectedMcpServers((prev) =>
      prev.map((item) =>
        item.serverId === serverId
          ? {
              ...item,
              useAllTools,
              selectedTools: useAllTools ? [] : item.selectedTools,
              exclusiveWholeServer: false,
              exclusiveTools: [],
            }
          : item
      )
    );
  }

  function toggleMcpTool(serverId: string, toolName: string) {
    setSelectedMcpServers((prev) =>
      prev.map((item) => {
        if (item.serverId !== serverId) return item;
        const nextTools = item.selectedTools.includes(toolName)
          ? item.selectedTools.filter((name) => name !== toolName)
          : [...item.selectedTools, toolName];
        return { ...item, selectedTools: nextTools };
      })
    );
  }

  function toggleMcpServerExclusive(serverId: string) {
    setSelectedMcpServers((prev) =>
      prev.map((item) =>
        item.serverId === serverId ? { ...item, exclusiveWholeServer: !item.exclusiveWholeServer } : item
      )
    );
  }

  function toggleMcpToolExclusive(serverId: string, toolName: string) {
    setSelectedMcpServers((prev) =>
      prev.map((item) => {
        if (item.serverId !== serverId) return item;
        const next = item.exclusiveTools.includes(toolName)
          ? item.exclusiveTools.filter((n) => n !== toolName)
          : [...item.exclusiveTools, toolName];
        return { ...item, exclusiveTools: next };
      })
    );
  }

  function toggleApiTool(toolId: string) {
    setSelectedApiTools((prev) => (prev.includes(toolId) ? prev.filter((item) => item !== toolId) : [...prev, toolId]));
  }

  function toggleExclusiveSource(key: string) {
    setExclusiveKeys((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const exclusiveToolSources: ToolSource[] = [
      ...selectedLocalTools.filter((n) => exclusiveKeys.includes(`local:${n}`)).map((n): ToolSource => ({ type: "local", name: n })),
      ...selectedMcpServers.flatMap((item): ToolSource[] => {
        if (item.useAllTools && item.exclusiveWholeServer) {
          return [{ type: "mcp", mcp_server_id: item.serverId }];
        }
        if (!item.useAllTools) {
          const excl = item.exclusiveTools.filter((t) => item.selectedTools.includes(t));
          if (excl.length > 0) return [{ type: "mcp", mcp_server_id: item.serverId, tools: excl }];
        }
        return [];
      }),
      ...selectedApiTools.filter((id) => exclusiveKeys.includes(`api:${id}`)).map((id): ToolSource => ({ type: "api", api_tool_id: id })),
    ];
    await onSubmit({
      name,
      description: description || undefined,
      guidance_prompt: guidancePrompt || undefined,
      model_config_json: llmConfigId ? { llm_config_id: llmConfigId } : undefined,
      tool_sources_json: toolSources.length ? toolSources : undefined,
      exclusive_tool_sources_json: exclusiveToolSources.length ? exclusiveToolSources : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-2xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">基本信息</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="collector-name">Collector 名称 *</FieldLabel>
              <Input id="collector-name" value={name} onChange={(event) => setName(event.target.value)} required placeholder="例如：市场预采集器" />
            </Field>
            <Field>
              <FieldLabel htmlFor="collector-description">描述</FieldLabel>
              <Textarea
                id="collector-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                placeholder="说明它负责在 Workflow 前收集哪类数据"
              />
            </Field>
            <Field>
              <FieldLabel>执行模型</FieldLabel>
              <div className="flex items-center gap-2">
                <Select value={llmConfigId || "__none__"} onValueChange={(value) => setLlmConfigId(!value || value === "__none__" ? "" : value)}>
                  <SelectTrigger className="w-full">
                    <span>{isLlmConfigsLoading ? "加载模型..." : llmConfigs?.find((config) => config.id === llmConfigId)?.name ?? "全局默认模型"}</span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">全局默认模型</SelectItem>
                    {llmConfigs?.map((config) => (
                      <SelectItem key={config.id} value={config.id}>
                        {config.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Link href="/models" target="_blank" title="前往模型管理">
                  <Button variant="outline" size="icon" type="button">
                    <ExternalLink className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </Field>
            <Field>
              <FieldLabel htmlFor="collector-guidance">Guidance Prompt</FieldLabel>
              <Textarea
                id="collector-guidance"
                value={guidancePrompt}
                onChange={(event) => setGuidancePrompt(event.target.value)}
                rows={4}
                placeholder="补充 Collector 采集顺序、优先级和工具使用偏好"
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">可用工具</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <FieldSet>
            <FieldLegend>本地工具</FieldLegend>
            <div className="grid gap-3 md:grid-cols-2">
              {LOCAL_TOOLS.map((tool) => {
                const checked = selectedLocalTools.includes(tool.name);
                const exclusiveKey = `local:${tool.name}`;
                return (
                  <div key={tool.name} className="rounded-lg border p-3 space-y-2">
                    <label className="flex cursor-pointer items-start gap-3">
                      <Checkbox checked={checked} onCheckedChange={() => toggleLocalTool(tool.name)} />
                      <div className="space-y-1">
                        <div className="font-medium">{tool.label}</div>
                        <p className="text-sm text-muted-foreground">{tool.description}</p>
                      </div>
                    </label>
                    {checked && (
                      <label className="flex cursor-pointer items-center gap-2 border-t pt-2">
                        <Checkbox checked={exclusiveKeys.includes(exclusiveKey)} onCheckedChange={() => toggleExclusiveSource(exclusiveKey)} />
                        <span className="text-xs text-muted-foreground">Collector 独占（下游节点不可使用）</span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </FieldSet>

          <FieldSet>
            <FieldLegend>MCP 工具服务</FieldLegend>
            <FieldDescription>勾选一个 MCP 服务后，可选择让 Collector 使用该服务的全部工具或指定工具。</FieldDescription>
            <div className="space-y-3">
              {(mcpServers ?? []).map((server) => {
                const selected = selectedMcpServers.find((item) => item.serverId === server.id);
                return (
                  <div key={server.id} className="rounded-lg border p-3">
                    <label className="flex cursor-pointer items-start gap-3">
                      <Checkbox checked={!!selected} onCheckedChange={() => toggleMcpServer(server.id)} disabled={isMcpServersLoading} />
                      <div className="space-y-1">
                        <div className="font-medium">{server.name}</div>
                        <p className="text-sm text-muted-foreground">{server.description || "未填写描述"}</p>
                      </div>
                    </label>
                    {selected ? (
                      <div className="mt-3 space-y-3 border-t pt-3">
                        <div className="flex gap-2">
                          <Button type="button" size="sm" variant={selected.useAllTools ? "default" : "outline"} onClick={() => setMcpMode(server.id, true)}>
                            全部工具
                          </Button>
                          <Button type="button" size="sm" variant={!selected.useAllTools ? "default" : "outline"} onClick={() => setMcpMode(server.id, false)}>
                            指定工具
                          </Button>
                        </div>
                        {!selected.useAllTools ? (
                          <div className="grid gap-2 md:grid-cols-2">
                            {(server.discovered_tools ?? []).map((tool) => {
                              const checked = selected.selectedTools.includes(tool.name);
                              return (
                                <div key={tool.name} className="rounded border px-3 py-2 text-sm space-y-1">
                                  <label className="flex cursor-pointer items-center gap-2">
                                    <Checkbox checked={checked} onCheckedChange={() => toggleMcpTool(server.id, tool.name)} />
                                    <span>{tool.name}</span>
                                  </label>
                                  {checked && (
                                    <label className="flex cursor-pointer items-center gap-2 pl-6">
                                      <Checkbox
                                        checked={selected.exclusiveTools.includes(tool.name)}
                                        onCheckedChange={() => toggleMcpToolExclusive(server.id, tool.name)}
                                      />
                                      <span className="text-xs text-muted-foreground">Collector 独占</span>
                                    </label>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <label className="flex cursor-pointer items-center gap-2 border-t pt-2">
                            <Checkbox
                              checked={selected.exclusiveWholeServer}
                              onCheckedChange={() => toggleMcpServerExclusive(server.id)}
                            />
                            <span className="text-xs text-muted-foreground">Collector 独占（下游节点不可使用）</span>
                          </label>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </FieldSet>

          <FieldSet>
            <FieldLegend>API 工具</FieldLegend>
            <div className="space-y-2">
              {(apiTools ?? []).map((tool) => {
                const checked = selectedApiTools.includes(tool.id);
                const exclusiveKey = `api:${tool.id}`;
                return (
                  <div key={tool.id} className="rounded-lg border p-3 space-y-2">
                    <label className="flex cursor-pointer items-start gap-3">
                      <Checkbox checked={checked} onCheckedChange={() => toggleApiTool(tool.id)} disabled={isApiToolsLoading} />
                      <div className="space-y-1">
                        <div className="font-medium">{tool.name}</div>
                        <p className="text-sm text-muted-foreground">{tool.description}</p>
                      </div>
                    </label>
                    {checked && (
                      <label className="flex cursor-pointer items-center gap-2 border-t pt-2">
                        <Checkbox checked={exclusiveKeys.includes(exclusiveKey)} onCheckedChange={() => toggleExclusiveSource(exclusiveKey)} />
                        <span className="text-xs text-muted-foreground">Collector 独占（下游节点不可使用）</span>
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          </FieldSet>
        </CardContent>
      </Card>

      <div className="flex gap-3">
        <Button type="submit" disabled={loading}>
          {loading ? "保存中…" : submitLabel}
        </Button>
        <Button type="button" variant="outline" onClick={() => history.back()}>
          返回
        </Button>
      </div>
    </form>
  );
}
