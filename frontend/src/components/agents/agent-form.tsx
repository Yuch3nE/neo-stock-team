"use client";

import { Bot, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldSet, FieldLegend, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useAPITools } from "@/hooks/use-api-tools";
import { useLLMConfigs } from "@/hooks/use-llm-configs";
import { useMCPServers } from "@/hooks/use-mcp-servers";
import { cn } from "@/lib/utils";
import type { APIToolSource, AgentCreate, AgentResponse, GuidanceCopilotAgentContext, LocalToolSource, MCPServerSource } from "@/types/api";

interface AgentFormProps {
  initial?: Partial<AgentResponse>;
  onSubmit: (data: AgentCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
  className?: string;
  guidancePromptValue?: string;
  onGuidancePromptChange?: (value: string) => void;
  onContextChange?: (context: GuidanceCopilotAgentContext) => void;
}

const LOCAL_TOOLS = [
  {
    name: "web_search",
    label: "网页搜索",
    description: "让助手可以上网查找公开信息和最新资料。",
  },
  {
    name: "code_executor",
    label: "代码执行",
    description: "让助手可以运行代码，用来计算、分析和验证结果。",
  },
  {
    name: "file_reader",
    label: "文件读取",
    description: "让助手可以读取项目里的文件，结合现有内容回答问题。",
  },
] as const;

interface MCPSelectionState {
  serverId: string;
  useAllTools: boolean;
  selectedTools: string[];
}

export function AgentForm({
  initial,
  onSubmit,
  loading,
  submitLabel = "保存",
  className,
  guidancePromptValue,
  onGuidancePromptChange,
  onContextChange,
}: AgentFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [roleDescription, setRoleDescription] = useState(initial?.role_description ?? "");
  const [systemPrompt, setSystemPrompt] = useState(initial?.system_prompt ?? "");
  const [guidancePrompt, setGuidancePrompt] = useState(initial?.guidance_prompt ?? "");
  const [llmConfigId, setLlmConfigId] = useState<string>(initial?.model_config_json?.llm_config_id ?? "");
  const [selectedTools, setSelectedTools] = useState<string[]>(
    initial?.tool_sources_json?.filter((tool): tool is LocalToolSource => tool.type === "local").map((tool) => tool.name) ?? []
  );
  const [selectedMcpServers, setSelectedMcpServers] = useState<MCPSelectionState[]>(
    initial?.tool_sources_json
      ?.filter((tool): tool is MCPServerSource => tool.type === "mcp" && !!tool.mcp_server_id)
      .map((tool) => ({
        serverId: tool.mcp_server_id!,
        useAllTools: tool.tools == null,
        selectedTools: tool.tools ?? [],
      })) ?? []
  );
  const [selectedApiTools, setSelectedApiTools] = useState<string[]>(
    initial?.tool_sources_json?.filter((tool): tool is APIToolSource => tool.type === "api").map((tool) => tool.api_tool_id) ?? []
  );

  const { data: llmConfigs, isLoading: isLlmConfigsLoading } = useLLMConfigs();
  const { data: mcpServers, isLoading: isMcpServersLoading } = useMCPServers();
  const { data: apiTools, isLoading: isApiToolsLoading } = useAPITools();
  const currentGuidancePrompt = guidancePromptValue ?? guidancePrompt;
  const selectedLlmConfig = llmConfigs?.find((config) => config.id === llmConfigId) ?? null;
  const availableMcpServers = (mcpServers ?? []).filter(
    (server) => server.is_active || selectedMcpServers.some((item) => item.serverId === server.id)
  );
  const availableApiTools = (apiTools ?? []).filter((tool) => tool.is_active || selectedApiTools.includes(tool.id));

  useEffect(() => {
    if (guidancePromptValue !== undefined) {
      setGuidancePrompt(guidancePromptValue);
    }
  }, [guidancePromptValue]);

  useEffect(() => {
    onContextChange?.({
      name,
      role_description: roleDescription || undefined,
      system_prompt: systemPrompt,
      guidance_prompt: currentGuidancePrompt || undefined,
    });
  }, [currentGuidancePrompt, name, onContextChange, roleDescription, systemPrompt]);

  function handleGuidancePromptChange(value: string) {
    setGuidancePrompt(value);
    onGuidancePromptChange?.(value);
  }

  function toggleTool(toolName: string) {
    setSelectedTools((prev) => (prev.includes(toolName) ? prev.filter((item) => item !== toolName) : [...prev, toolName]));
  }

  function toggleMcpServer(serverId: string) {
    setSelectedMcpServers((prev) => {
      const exists = prev.some((item) => item.serverId === serverId);
      if (exists) {
        return prev.filter((item) => item.serverId !== serverId);
      }
      return [...prev, { serverId, useAllTools: true, selectedTools: [] }];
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
            }
          : item
      )
    );
  }

  function toggleMcpTool(serverId: string, toolName: string) {
    setSelectedMcpServers((prev) =>
      prev.map((item) => {
        if (item.serverId !== serverId) return item;
        const selected = item.selectedTools.includes(toolName)
          ? item.selectedTools.filter((name) => name !== toolName)
          : [...item.selectedTools, toolName];
        return { ...item, selectedTools: selected };
      })
    );
  }

  function toggleApiTool(toolId: string) {
    setSelectedApiTools((prev) => (prev.includes(toolId) ? prev.filter((item) => item !== toolId) : [...prev, toolId]));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const localSources = selectedTools.map((toolName) => ({ type: "local" as const, name: toolName }));
    const mcpSources = selectedMcpServers.map((item) => ({
      type: "mcp" as const,
      mcp_server_id: item.serverId,
      tools: item.useAllTools ? null : item.selectedTools,
    }));
    const apiSources = selectedApiTools.map((toolId) => ({ type: "api" as const, api_tool_id: toolId }));
    const toolSources = [...localSources, ...mcpSources, ...apiSources];
    await onSubmit({
      name,
      role_description: roleDescription || undefined,
      system_prompt: systemPrompt,
      guidance_prompt: currentGuidancePrompt || undefined,
      model_config_json: llmConfigId ? { llm_config_id: llmConfigId } : undefined,
      tool_sources_json: toolSources.length ? toolSources : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className={cn("flex max-w-2xl flex-col gap-6", className)}>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">基本信息</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start">
              <Field>
                <FieldLabel htmlFor="name">助手名称 *</FieldLabel>
                <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required placeholder="例如：市场分析助手" />
              </Field>
              <Field>
                <FieldLabel>对话模型</FieldLabel>
                <div className="flex items-center gap-2">
                  <Select value={llmConfigId || "__none__"} onValueChange={(value) => setLlmConfigId(!value || value === "__none__" ? "" : value)} disabled={isLlmConfigsLoading}>
                    <SelectTrigger className="w-full">
                      <span className={cn("truncate", !selectedLlmConfig && "text-muted-foreground")}>
                        {isLlmConfigsLoading ? "加载模型..." : selectedLlmConfig?.name ?? "全局默认模型"}
                      </span>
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
            </div>
            <Field>
              <FieldLabel htmlFor="role">助手定位</FieldLabel>
              <Input
                id="role"
                value={roleDescription}
                onChange={(event) => setRoleDescription(event.target.value)}
                placeholder="例如：擅长股票分析和研究总结的助手"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="system-prompt">回答规则 *</FieldLabel>
              <Textarea
                id="system-prompt"
                value={systemPrompt}
                onChange={(event) => setSystemPrompt(event.target.value)}
                rows={5}
                placeholder="告诉助手它要做什么、怎么回答、有哪些限制..."
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="guidance-prompt">任务补充说明</FieldLabel>
              <Textarea
                id="guidance-prompt"
                value={currentGuidancePrompt}
                onChange={(event) => handleGuidancePromptChange(event.target.value)}
                rows={3}
                placeholder="可选，用来补充这类任务的重点、风格或注意事项"
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      {!llmConfigs?.length && !isLlmConfigsLoading ? (
        <Empty className="border border-dashed border-border/70 bg-muted/20">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bot className="size-4" />
            </EmptyMedia>
            <EmptyTitle>还没有可用模型</EmptyTitle>
            <EmptyDescription>请先去模型管理添加一个模型，再回来为这个助手选择。</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">可用能力</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">可开启的能力</FieldLegend>
              <FieldDescription>按需开启助手可以使用的能力。</FieldDescription>
              <div className="grid gap-3 md:grid-cols-2" data-slot="checkbox-group">
                {LOCAL_TOOLS.map((tool) => {
                  const fieldId = `tool-${tool.name}`;
                  const checked = selectedTools.includes(tool.name);

                  return (
                    <label key={tool.name} htmlFor={fieldId} className="block cursor-pointer">
                      <Field
                        orientation="horizontal"
                        className={cn(
                          "rounded-xl border px-4 py-3 transition-colors",
                          checked ? "border-primary/50 bg-primary/5" : "border-border/60 bg-background hover:border-border"
                        )}
                      >
                        <Checkbox id={fieldId} checked={checked} onCheckedChange={() => toggleTool(tool.name)} />
                        <FieldContent>
                          <FieldTitle>{tool.label}</FieldTitle>
                          <div className="font-mono text-xs text-muted-foreground">{tool.name}</div>
                          <FieldDescription>{tool.description}</FieldDescription>
                        </FieldContent>
                      </Field>
                    </label>
                  );
                })}
              </div>
            </FieldSet>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">MCP 服务</CardTitle>
        </CardHeader>
        <CardContent>
          {!availableMcpServers.length && !isMcpServersLoading ? (
            <Empty className="border border-dashed border-border/70 bg-muted/20">
              <EmptyHeader>
                <EmptyMedia variant="icon">MCP</EmptyMedia>
                <EmptyTitle>还没有可用 MCP 服务</EmptyTitle>
                <EmptyDescription>
                  先去 MCP 管理注册并测试一个服务，再回来给这个助手使用。
                  <Link href="/mcp-servers" target="_blank" className="ml-1 text-primary underline underline-offset-4">
                    前往 MCP 管理
                  </Link>
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <FieldGroup>
              <FieldDescription>选中的 MCP 服务默认使用全部工具；只有在需要时再切换为自定义工具。</FieldDescription>
              <div className="space-y-3">
                {availableMcpServers.map((server) => {
                  const selected = selectedMcpServers.find((item) => item.serverId === server.id);
                  const toolCount = server.discovered_tools?.length ?? 0;
                  return (
                    <div key={server.id} className={cn("rounded-xl border p-4", selected ? "border-primary/50 bg-primary/5" : "border-border/60")}>
                      <div className="flex items-start gap-3">
                        <Checkbox
                          id={`mcp-${server.id}`}
                          checked={!!selected}
                          onCheckedChange={() => toggleMcpServer(server.id)}
                        />
                        <div className="flex-1 space-y-3">
                          <label htmlFor={`mcp-${server.id}`} className="block cursor-pointer">
                            <div className="font-medium">{server.name}</div>
                            <div className="text-sm text-muted-foreground">
                              {server.description || "未填写说明"} · {server.transport_type} · 已发现 {toolCount} 个工具
                            </div>
                          </label>

                          {selected ? (
                            <div className="space-y-3">
                              <div className="flex gap-2">
                                <Button type="button" size="sm" variant={selected.useAllTools ? "default" : "outline"} onClick={() => setMcpMode(server.id, true)}>
                                  全部工具
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={!selected.useAllTools ? "default" : "outline"}
                                  onClick={() => setMcpMode(server.id, false)}
                                >
                                  自定义工具
                                </Button>
                              </div>

                              {!selected.useAllTools ? (
                                toolCount ? (
                                  <div className="grid gap-2 md:grid-cols-2">
                                    {server.discovered_tools?.map((tool) => {
                                      const checked = selected.selectedTools.includes(tool.name);
                                      return (
                                        <label key={tool.name} className="flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2">
                                          <Checkbox checked={checked} onCheckedChange={() => toggleMcpTool(server.id, tool.name)} />
                                          <div className="min-w-0">
                                            <div className="text-sm font-medium">{tool.name}</div>
                                            {tool.description ? <div className="text-xs text-muted-foreground">{tool.description}</div> : null}
                                          </div>
                                        </label>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="text-sm text-muted-foreground">这个服务还没有工具快照，先去 MCP 管理页测试它。</div>
                                )
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </FieldGroup>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">API 工具</CardTitle>
        </CardHeader>
        <CardContent>
          {!availableApiTools.length && !isApiToolsLoading ? (
            <Empty className="border border-dashed border-border/70 bg-muted/20">
              <EmptyHeader>
                <EmptyMedia variant="icon">API</EmptyMedia>
                <EmptyTitle>还没有可用 API 工具</EmptyTitle>
                <EmptyDescription>
                  先去 API 工具管理创建一个工具，再回来给这个助手使用。
                  <Link href="/api-tools" target="_blank" className="ml-1 text-primary underline underline-offset-4">
                    前往 API 工具
                  </Link>
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <FieldGroup>
              <FieldDescription>按需勾选助手可调用的 API 工具。</FieldDescription>
              <div className="grid gap-3 md:grid-cols-2">
                {availableApiTools.map((tool) => {
                  const checked = selectedApiTools.includes(tool.id);
                  return (
                    <label key={tool.id} className="block cursor-pointer">
                      <Field
                        orientation="horizontal"
                        className={cn(
                          "rounded-xl border px-4 py-3 transition-colors",
                          checked ? "border-primary/50 bg-primary/5" : "border-border/60 bg-background hover:border-border"
                        )}
                      >
                        <Checkbox checked={checked} onCheckedChange={() => toggleApiTool(tool.id)} />
                        <FieldContent>
                          <FieldTitle>{tool.name}</FieldTitle>
                          <div className="font-mono text-xs text-muted-foreground">
                            {tool.method} · {tool.url}
                          </div>
                          <FieldDescription>{tool.description}</FieldDescription>
                        </FieldContent>
                      </Field>
                    </label>
                  );
                })}
              </div>
            </FieldGroup>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => history.back()}>
          取消
        </Button>
        <Button type="submit" disabled={loading}>
          {loading ? "保存中…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
