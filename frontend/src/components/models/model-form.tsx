"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { LLMConfigCreate, LLMConfigResponse, ReasoningConfig } from "@/types/api";

interface ModelFormProps {
  initial?: Partial<LLMConfigResponse>;
  onSubmit: (data: LLMConfigCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const PROVIDERS = ["openai", "anthropic", "deepseek", "dashscope", "gemini", "litellm", "openai_compatible"];
const EFFORT_OPTIONS = ["low", "medium", "high"] as const;

export function ModelForm({ initial, onSubmit, loading, submitLabel = "保存" }: ModelFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [provider, setProvider] = useState(initial?.provider ?? "openai");
  const [model, setModel] = useState(initial?.model ?? "gpt-4o");
  const [baseUrl, setBaseUrl] = useState(initial?.base_url ?? "");
  const [apiKey, setApiKey] = useState("");
  const [temperature, setTemperature] = useState(initial?.temperature?.toString() ?? "0.3");
  const [maxTokens, setMaxTokens] = useState(initial?.max_tokens?.toString() ?? "4096");
  const [extraParamsStr, setExtraParamsStr] = useState(initial?.extra_params ? JSON.stringify(initial.extra_params, null, 2) : "");
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);

  // Reasoning 配置
  const [reasoningEnabled, setReasoningEnabled] = useState(initial?.reasoning?.enabled ?? false);
  const [reasoningEffort, setReasoningEffort] = useState<"low" | "medium" | "high">(initial?.reasoning?.effort ?? "medium");
  const [reasoningBudget, setReasoningBudget] = useState(initial?.reasoning?.budget_tokens?.toString() ?? "8000");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    let extraParams: Record<string, unknown> | null = null;
    if (extraParamsStr.trim()) {
      try {
        extraParams = JSON.parse(extraParamsStr);
      } catch {
        alert("额外参数必须是合法的 JSON");
        return;
      }
    }

    const reasoning: ReasoningConfig | null = reasoningEnabled
      ? {
          enabled: true,
          effort: reasoningEffort,
          budget_tokens: parseInt(reasoningBudget, 10) || 8000,
        }
      : null;

    const payload: LLMConfigCreate = {
      name,
      provider,
      model,
      temperature: parseFloat(temperature) || 0.3,
      max_tokens: parseInt(maxTokens, 10) || 4096,
      is_active: isActive,
    };

    if (baseUrl.trim()) payload.base_url = baseUrl.trim();
    if (apiKey.trim()) payload.api_key = apiKey.trim();
    if (extraParams) payload.extra_params = extraParams;
    if (reasoning) payload.reasoning = reasoning;

    await onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>基本信息</CardTitle>
          <CardDescription>设置模型的基础属性和来源。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">
              配置名称 <span className="text-red-500">*</span>
            </Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="例如：开发环境专用 OpenAI" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>
                Provider <span className="text-red-500">*</span>
              </Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                required
              >
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="model">
                Model ID <span className="text-red-500">*</span>
              </Label>
              <Input id="model" value={model} onChange={(e) => setModel(e.target.value)} required placeholder="例如：gpt-4o" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>连接与凭证</CardTitle>
          <CardDescription>配置 API 访问路径及认证密钥。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="baseUrl">Base URL</Label>
            <Input
              id="baseUrl"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="（非必填）通常配合 openai_compatible 使用，例如 https://api.deepseek.com/v1"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="apiKey">API Key（加密存储）</Label>
            <Input
              id="apiKey"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={initial?.api_key_masked ? `已有配置：${initial.api_key_masked}。填写将覆盖原值` : "sk-..."}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>参数调优</CardTitle>
          <CardDescription>设置温度、生成长度等推理参数。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="temperature">Temperature</Label>
              <Input id="temperature" type="number" step="0.1" value={temperature} onChange={(e) => setTemperature(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="maxTokens">Max Tokens</Label>
              <Input id="maxTokens" type="number" value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="extraParams">
              额外参数 / extra_body（JSON）
              <span className="ml-2 text-xs text-muted-foreground">
                透传给 LLM API 请求体，如 <code>{'{ "stream_options": { "include_usage": true } }'}</code>
              </span>
            </Label>
            <Textarea
              id="extraParams"
              className="h-24 font-mono text-sm leading-normal"
              value={extraParamsStr}
              onChange={(e) => setExtraParamsStr(e.target.value)}
              placeholder='{"stream_options": {"include_usage": true}}'
            />
          </div>

          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="isActive"
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            <Label htmlFor="isActive" className="cursor-pointer font-normal">
              启用此模型配置
            </Label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Reasoning 配置</CardTitle>
          <CardDescription>为支持推理的模型（如 o1/o3、claude-3.7、gemini-2.5）启用思考链。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="reasoningEnabled"
              className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
              checked={reasoningEnabled}
              onChange={(e) => setReasoningEnabled(e.target.checked)}
            />
            <Label htmlFor="reasoningEnabled" className="cursor-pointer font-normal">
              启用 Reasoning
            </Label>
          </div>

          {reasoningEnabled && (
            <div className="grid grid-cols-2 gap-4 pt-2">
              <div className="space-y-2">
                <Label>Effort（OpenAI / LiteLLM）</Label>
                <select
                  className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                  value={reasoningEffort}
                  onChange={(e) => setReasoningEffort(e.target.value as "low" | "medium" | "high")}
                >
                  {EFFORT_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="reasoningBudget">Budget Tokens（Anthropic / Gemini）</Label>
                <Input
                  id="reasoningBudget"
                  type="number"
                  value={reasoningBudget}
                  onChange={(e) => setReasoningBudget(e.target.value)}
                  placeholder="8000"
                />
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex justify-end pt-4">
        <Button type="submit" disabled={loading || !name.trim() || !model.trim()}>
          {loading ? "提交中..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
