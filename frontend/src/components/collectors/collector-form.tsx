"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToolSourceTable, entriesToToolSources, toolSourcesToEntries } from "@/components/tools/tool-source-table";
import { useAPITools } from "@/hooks/use-api-tools";
import { useLLMConfigs } from "@/hooks/use-llm-configs";
import { useMCPServers } from "@/hooks/use-mcp-servers";
import type { CollectorCreate, CollectorResponse, ToolSource } from "@/types/api";

interface CollectorFormProps {
  initial?: Partial<CollectorResponse>;
  onSubmit: (data: CollectorCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const LOCAL_TOOLS = [
  { name: "search_stock_info", label: "股票基础信息", description: "搜索股票名称、行业、市值和估值等基础信息。" },
  { name: "get_financial_data", label: "财务数据", description: "抓取近年财务数据，供后续分析节点直接消费。" },
];

export function CollectorForm({ initial, onSubmit, loading, submitLabel = "保存" }: CollectorFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [guidancePrompt, setGuidancePrompt] = useState(initial?.guidance_prompt ?? "");
  const [llmConfigId, setLlmConfigId] = useState<string>(initial?.model_config_json?.llm_config_id ?? "");
  const [toolSources, setToolSources] = useState<ToolSource[]>(initial?.tool_sources_json ?? []);
  const [exclusiveSources, setExclusiveSources] = useState<ToolSource[]>(initial?.exclusive_tool_sources_json ?? []);

  const { data: llmConfigs, isLoading: isLlmConfigsLoading } = useLLMConfigs();
  const { data: mcpServers } = useMCPServers();
  const { data: apiTools } = useAPITools();
  const defaultLlmConfig = llmConfigs?.find((config) => config.is_default) ?? null;

  const toolEntries = useMemo(
    () => toolSourcesToEntries(toolSources, exclusiveSources, LOCAL_TOOLS, mcpServers ?? [], apiTools ?? []),
    [toolSources, exclusiveSources, mcpServers, apiTools],
  );

  function handleToolEntriesChange(entries: ReturnType<typeof toolSourcesToEntries>) {
    const { toolSources: ts, exclusiveSources: es } = entriesToToolSources(entries);
    setToolSources(ts);
    setExclusiveSources(es);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    await onSubmit({
      name,
      description: description || undefined,
      guidance_prompt: guidancePrompt || undefined,
      model_config_json: llmConfigId ? { llm_config_id: llmConfigId } : undefined,
      tool_sources_json: toolSources.length ? toolSources : undefined,
      exclusive_tool_sources_json: exclusiveSources.length ? exclusiveSources : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-3xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">基本信息</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="collector-name">名称 *</FieldLabel>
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
                  <span>{isLlmConfigsLoading ? "加载模型..." : llmConfigs?.find((config) => config.id === llmConfigId)?.name ?? (defaultLlmConfig ? `全局默认（${defaultLlmConfig.name}）` : "全局默认模型")}</span>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">{defaultLlmConfig ? `全局默认（${defaultLlmConfig.name}）` : "全局默认模型"}</SelectItem>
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
                placeholder="补充采集顺序、优先级和工具使用偏好"
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">可用工具</CardTitle>
        </CardHeader>
        <CardContent>
          <ToolSourceTable
            localTools={LOCAL_TOOLS}
            mcpServers={mcpServers ?? []}
            apiTools={apiTools ?? []}
            value={toolEntries}
            onChange={handleToolEntriesChange}
            showExclusive
          />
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
