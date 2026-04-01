"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { X, Plus } from "lucide-react";
import type { AgentCreate, AgentResponse, ModelConfig, LocalToolSource } from "@/types/api";

interface AgentFormProps {
  initial?: Partial<AgentResponse>;
  onSubmit: (data: AgentCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const PROVIDERS = ["openai", "anthropic", "deepseek", "dashscope", "gemini", "litellm", "openai_compatible"];

const LOCAL_TOOLS = ["web_search", "code_executor", "file_reader"];

function defaultModelConfig(): ModelConfig {
  return {
    provider: "openai",
    model: "gpt-4o",
    temperature: 0.3,
    max_tokens: 4096,
    base_url: null,
    api_key_env: null,
  };
}

export function AgentForm({ initial, onSubmit, loading, submitLabel = "保存" }: AgentFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [roleDescription, setRoleDescription] = useState(initial?.role_description ?? "");
  const [systemPrompt, setSystemPrompt] = useState(initial?.system_prompt ?? "");
  const [guidancePrompt, setGuidancePrompt] = useState(initial?.guidance_prompt ?? "");
  const [useModel, setUseModel] = useState(!!initial?.model_config_json);
  const [modelConfig, setModelConfig] = useState<ModelConfig>(
    initial?.model_config_json ?? defaultModelConfig()
  );
  const [selectedTools, setSelectedTools] = useState<string[]>(
    (initial?.tool_sources_json?.filter((t): t is LocalToolSource => t.type === "local")
      .map((t) => t.name)) ?? []
  );

  function toggleTool(tool: string) {
    setSelectedTools((prev) =>
      prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onSubmit({
      name,
      role_description: roleDescription || undefined,
      system_prompt: systemPrompt,
      guidance_prompt: guidancePrompt || undefined,
      model_config_json: useModel ? modelConfig : undefined,
      tool_sources_json: selectedTools.length
        ? selectedTools.map((name) => ({ type: "local" as const, name }))
        : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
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
            <Input
              id="role"
              value={roleDescription}
              onChange={(e) => setRoleDescription(e.target.value)}
              placeholder="如：资深量化分析师"
            />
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
              value={guidancePrompt}
              onChange={(e) => setGuidancePrompt(e.target.value)}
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
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setUseModel((v) => !v)}
            >
              {useModel ? "使用默认模型" : "自定义模型"}
            </Button>
          </div>
        </CardHeader>
        {useModel && (
          <CardContent className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Provider</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={modelConfig.provider}
                onChange={(e) =>
                  setModelConfig((c) => ({ ...c, provider: e.target.value }))
                }
              >
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Model</Label>
              <Input
                value={modelConfig.model}
                onChange={(e) => setModelConfig((c) => ({ ...c, model: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Temperature</Label>
              <Input
                type="number"
                step="0.1"
                min="0"
                max="2"
                value={modelConfig.temperature}
                onChange={(e) =>
                  setModelConfig((c) => ({ ...c, temperature: parseFloat(e.target.value) }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Max Tokens</Label>
              <Input
                type="number"
                value={modelConfig.max_tokens}
                onChange={(e) =>
                  setModelConfig((c) => ({ ...c, max_tokens: parseInt(e.target.value) }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Base URL（可选）</Label>
              <Input
                value={modelConfig.base_url ?? ""}
                onChange={(e) =>
                  setModelConfig((c) => ({ ...c, base_url: e.target.value || null }))
                }
                placeholder="https://api.example.com/v1"
              />
            </div>
            <div className="space-y-1.5">
              <Label>API Key 环境变量</Label>
              <Input
                value={modelConfig.api_key_env ?? ""}
                onChange={(e) =>
                  setModelConfig((c) => ({ ...c, api_key_env: e.target.value || null }))
                }
                placeholder="OPENAI_API_KEY"
              />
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
                {selectedTools.includes(tool) ? (
                  <X className="h-3 w-3 mr-1" />
                ) : (
                  <Plus className="h-3 w-3 mr-1" />
                )}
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
        <Button type="submit" disabled={loading}>
          {loading ? "保存中…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
