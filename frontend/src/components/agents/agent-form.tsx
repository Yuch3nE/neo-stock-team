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

  const { data: llmConfigs, isLoading: isLlmConfigsLoading } = useLLMConfigs();
  const currentGuidancePrompt = guidancePromptValue ?? guidancePrompt;
  const selectedLlmConfig = llmConfigs?.find((config) => config.id === llmConfigId) ?? null;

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
      model_config_json: llmConfigId ? { llm_config_id: llmConfigId } : undefined,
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
