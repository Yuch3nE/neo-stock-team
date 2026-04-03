"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { X, Plus, ExternalLink } from "lucide-react";
import type { AgentCreate, AgentResponse, GuidanceCopilotAgentContext, LocalToolSource } from "@/types/api";
import { useLLMConfigs } from "@/hooks/use-llm-configs";
import Link from "next/link";
import { cn } from "@/lib/utils";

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

const LOCAL_TOOLS = ["web_search", "code_executor", "file_reader"];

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
  const [llmConfigId, setLlmConfigId] = useState<string>(
    initial?.model_config_json?.llm_config_id ?? ""
  );
  const [selectedTools, setSelectedTools] = useState<string[]>(
    initial?.tool_sources_json?.filter((t): t is LocalToolSource => t.type === "local").map((t) => t.name) ?? []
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

  function toggleTool(tool: string) {
    setSelectedTools((prev) => (prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]));
  }

  function handleGuidancePromptChange(value: string) {
    setGuidancePrompt(value);
    onGuidancePromptChange?.(value);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onSubmit({
      name,
      role_description: roleDescription || undefined,
      system_prompt: systemPrompt,
      guidance_prompt: currentGuidancePrompt || undefined,
      model_config_json: useModel && llmConfigId ? { llm_config_id: llmConfigId } : undefined,
      tool_sources_json: selectedTools.length ? selectedTools.map((name) => ({ type: "local" as const, name })) : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className={cn("max-w-2xl space-y-6", className)}>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">基本信息</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="name">名称 *</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="role">角色描述</Label>
            <Input id="role" value={roleDescription} onChange={(e) => setRoleDescription(e.target.value)} placeholder="如：资深量化分析师" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="system-prompt">System Prompt *</Label>
            <Textarea
              id="system-prompt"
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              rows={5}
              placeholder="输入系统提示词…"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="guidance-prompt">Guidance Prompt</Label>
            <Textarea
              id="guidance-prompt"
              value={currentGuidancePrompt}
              onChange={(e) => handleGuidancePromptChange(e.target.value)}
              rows={3}
              placeholder="可选，任务引导提示词…"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">LLM 模型配置</CardTitle>
            <Button type="button" variant="ghost" size="sm" onClick={() => setUseModel((v) => !v)}>
              {useModel ? "使用全局默认模型" : "指定具体模型"}
            </Button>
          </div>
        </CardHeader>
        {useModel && (
          <CardContent className="space-y-3">
            <Label>从模型配置池选择</Label>
            <div className="flex items-center gap-2">
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
                value={llmConfigId}
                onChange={(e) => setLlmConfigId(e.target.value)}
                disabled={isLlmConfigsLoading}
                required
              >
                <option value="">-- 请选择模型配置 --</option>
                {llmConfigs?.map((config) => (
                  <option key={config.id} value={config.id}>
                    {config.name}（{config.provider} / {config.model}）
                  </option>
                ))}
              </select>
              <Link href="/models" target="_blank" title="前往模型管理新增配置">
                <Button variant="outline" size="icon" type="button">
                  <ExternalLink className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">工具选择</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {LOCAL_TOOLS.map((tool) => (
              <Badge
                key={tool}
                variant={selectedTools.includes(tool) ? "default" : "outline"}
                className="cursor-pointer select-none"
                onClick={() => toggleTool(tool)}
              >
                {selectedTools.includes(tool) ? <X className="mr-1 h-3 w-3" /> : <Plus className="mr-1 h-3 w-3" />}
                {tool}
              </Badge>
            ))}
          </div>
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
