"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type { LLMConfigCreate, LLMConfigResponse } from "@/types/api";

interface ModelFormProps {
  initial?: Partial<LLMConfigResponse>;
  onSubmit: (data: LLMConfigCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const PROVIDERS = ["openai", "anthropic", "deepseek", "dashscope", "gemini", "litellm", "openai_compatible"];

export function ModelForm({ initial, onSubmit, loading, submitLabel = "保存" }: ModelFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [provider, setProvider] = useState(initial?.provider ?? "openai");
  const [model, setModel] = useState(initial?.model ?? "gpt-4o");
  const [baseUrl, setBaseUrl] = useState(initial?.base_url ?? "");
  const [apiKey, setApiKey] = useState("");
  const [apiKeyEnv, setApiKeyEnv] = useState(initial?.api_key_env ?? "");
  const [temperature, setTemperature] = useState(initial?.temperature?.toString() ?? "0.3");
  const [maxTokens, setMaxTokens] = useState(initial?.max_tokens?.toString() ?? "4096");
  const [extraParamsStr, setExtraParamsStr] = useState(
    initial?.extra_params ? JSON.stringify(initial.extra_params, null, 2) : ""
  );
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);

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

    const payload: LLMConfigCreate = {
      name,
      provider,
      model,
      temperature: parseFloat(temperature) || 0.3,
      max_tokens: parseInt(maxTokens, 10) || 4096,
      is_active: isActive,
    };

    if (baseUrl.trim()) payload.base_url = baseUrl.trim();
    // 只有非空时才更新 API Key
    if (apiKey.trim()) payload.api_key = apiKey.trim();
    if (apiKeyEnv.trim()) payload.api_key_env = apiKeyEnv.trim();
    if (extraParams) payload.extra_params = extraParams;

    await onSubmit(payload);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>基本信息</CardTitle>
          <CardDescription>设置模型的基础属性和来源。</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">配置名称 <span className="text-red-500">*</span></Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="例如：开发环境专用 OpenAI" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Provider <span className="text-red-500">*</span></Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                required
              >
                {PROVIDERS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="model">Model ID <span className="text-red-500">*</span></Label>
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
            <Input id="baseUrl" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="（非必填）通常配合 openai_compatible 使用，例如 https://api.deepseek.com/v1" />
          </div>
          
          <div className="space-y-2">
            <Label htmlFor="apiKey">API Key（明文会被加密存储）</Label>
            <Input 
              id="apiKey" 
              type="password" 
              value={apiKey} 
              onChange={(e) => setApiKey(e.target.value)} 
              placeholder={initial?.api_key_masked ? `已有配置：${initial.api_key_masked}。填写将覆盖原值` : "sk-..."} 
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="apiKeyEnv">API Key 环境变量名</Label>
            <Input id="apiKeyEnv" value={apiKeyEnv} onChange={(e) => setApiKeyEnv(e.target.value)} placeholder="（非必填）API Key未提供时自动回退。例如 OPENAI_API_KEY" />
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
            <Label htmlFor="extraParams">额外参数 (JSON)</Label>
            <Textarea 
              id="extraParams" 
              className="font-mono text-sm leading-normal h-24" 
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
            <Label htmlFor="isActive" className="cursor-pointer font-normal">启用此模型配置</Label>
          </div>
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
