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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useLLMConfigs } from "@/hooks/use-llm-configs";
import { cn } from "@/lib/utils";
import type { AgentCreate, AgentResponse, GuidanceCopilotAgentContext, LocalToolSource } from "@/types/api";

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
    description: "允许 Agent 查询网页与外部信息。",
  },
  {
    name: "code_executor",
    label: "代码执行",
    description: "允许 Agent 执行代码片段并分析运行结果。",
  },
  {
    name: "file_reader",
    label: "文件读取",
    description: "允许 Agent 读取项目内文件与本地上下文。",
  },
] as const;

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
  const [useModel, setUseModel] = useState(!!initial?.model_config_json);
  const [llmConfigId, setLlmConfigId] = useState<string>(initial?.model_config_json?.llm_config_id ?? "");
  const [selectedTools, setSelectedTools] = useState<string[]>(
    initial?.tool_sources_json?.filter((tool): tool is LocalToolSource => tool.type === "local").map((tool) => tool.name) ?? []
  );

  const { data: llmConfigs, isLoading: isLlmConfigsLoading } = useLLMConfigs();
  const currentGuidancePrompt = guidancePromptValue ?? guidancePrompt;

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

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    await onSubmit({
      name,
      role_description: roleDescription || undefined,
      system_prompt: systemPrompt,
      guidance_prompt: currentGuidancePrompt || undefined,
      model_config_json: useModel && llmConfigId ? { llm_config_id: llmConfigId } : undefined,
      tool_sources_json: selectedTools.length ? selectedTools.map((toolName) => ({ type: "local" as const, name: toolName })) : undefined,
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
            <Field>
              <FieldLabel htmlFor="name">名称 *</FieldLabel>
              <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required />
            </Field>
            <Field>
              <FieldLabel htmlFor="role">角色描述</FieldLabel>
              <Input
                id="role"
                value={roleDescription}
                onChange={(event) => setRoleDescription(event.target.value)}
                placeholder="如：资深量化分析师"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="system-prompt">System Prompt *</FieldLabel>
              <Textarea
                id="system-prompt"
                value={systemPrompt}
                onChange={(event) => setSystemPrompt(event.target.value)}
                rows={5}
                placeholder="输入系统提示词…"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="guidance-prompt">Guidance Prompt</FieldLabel>
              <Textarea
                id="guidance-prompt"
                value={currentGuidancePrompt}
                onChange={(event) => handleGuidancePromptChange(event.target.value)}
                rows={3}
                placeholder="可选，任务引导提示词…"
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="text-base">LLM 模型配置</CardTitle>
            <Button type="button" variant="ghost" size="sm" onClick={() => setUseModel((value) => !value)}>
              {useModel ? "使用全局默认模型" : "指定具体模型"}
            </Button>
          </div>
        </CardHeader>
        {useModel ? (
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldContent>
                  <FieldLabel>从模型配置池选择</FieldLabel>
                  <FieldDescription>如果不指定，Agent 会回退到全局默认模型配置。</FieldDescription>
                </FieldContent>
                <div className="flex items-center gap-2">
                  <Select
                    value={llmConfigId || "__none__"}
                    onValueChange={(value) => setLlmConfigId(!value || value === "__none__" ? "" : value)}
                    disabled={isLlmConfigsLoading}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="请选择模型配置" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none__">-- 请选择模型配置 --</SelectItem>
                      {llmConfigs?.map((config) => (
                        <SelectItem key={config.id} value={config.id}>
                          {config.name}（{config.provider} / {config.model}）
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Link href="/models" target="_blank" title="前往模型管理新增配置">
                    <Button variant="outline" size="icon" type="button">
                      <ExternalLink className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </Field>
              {!llmConfigs?.length && !isLlmConfigsLoading ? (
                <Empty className="border border-dashed border-border/70 bg-muted/20">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Bot className="size-4" />
                    </EmptyMedia>
                    <EmptyTitle>还没有模型配置</EmptyTitle>
                    <EmptyDescription>先去模型管理创建配置，再回来为 Agent 绑定。</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              ) : null}
            </FieldGroup>
          </CardContent>
        ) : null}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">工具选择</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <FieldSet>
              <FieldLegend variant="label">本地工具源</FieldLegend>
              <FieldDescription>可以多选，当前只展示项目内置的本地工具。</FieldDescription>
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

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => history.back()}>
          取消
        </Button>
        <Button type="submit" disabled={loading || (useModel && !llmConfigId)}>
          {loading ? "保存中…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
