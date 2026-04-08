"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { LLMConfigCreate, LLMConfigResponse, ReasoningConfig } from "@/types/api";
import { showErrorToast } from "@/lib/utils";

import { getProviderMeta } from "./provider-badge";

interface ModelFormProps {
  initial?: Partial<LLMConfigResponse>;
  onSubmit: (data: LLMConfigCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const PROVIDERS = ["openai", "anthropic", "deepseek", "dashscope", "gemini", "litellm", "openai_compatible"];
const EFFORT_OPTIONS = ["low", "medium", "high"] as const;

function ProviderOption({ provider }: { provider: string }) {
  const { label, icon: Icon } = getProviderMeta(provider);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{label}</span>
    </div>
  );
}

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
  const [reasoningEnabled, setReasoningEnabled] = useState(initial?.reasoning?.enabled ?? false);
  const [reasoningEffort, setReasoningEffort] = useState<"low" | "medium" | "high">(initial?.reasoning?.effort ?? "medium");
  const [reasoningBudget, setReasoningBudget] = useState(initial?.reasoning?.budget_tokens?.toString() ?? "8000");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();

    let extraParams: Record<string, unknown> | null = null;
    if (extraParamsStr.trim()) {
      try {
        extraParams = JSON.parse(extraParamsStr);
      } catch {
        toast.error("额外参数必须是合法的 JSON");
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

    try {
      await onSubmit(payload);
    } catch (err) {
      showErrorToast(err, "保存失败");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="flex max-w-3xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>基本信息</CardTitle>
          <CardDescription>设置模型的基础属性和来源。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="name">
                配置名称 <span className="text-destructive">*</span>
              </FieldLabel>
              <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required placeholder="例如：开发环境专用 OpenAI" />
            </Field>

            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel>
                  提供方 <span className="text-destructive">*</span>
                </FieldLabel>
                <Select value={provider} onValueChange={(value) => setProvider(value ?? "openai")} required>
                  <SelectTrigger className="w-full">
                    <ProviderOption provider={provider} />
                  </SelectTrigger>
                  <SelectContent>
                    {PROVIDERS.map((item) => (
                      <SelectItem key={item} value={item}>
                        <ProviderOption provider={item} />
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel htmlFor="model">
                  模型标识 <span className="text-destructive">*</span>
                </FieldLabel>
                <Input id="model" value={model} onChange={(event) => setModel(event.target.value)} required placeholder="例如：gpt-4o" />
              </Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>连接与凭证</CardTitle>
          <CardDescription>配置 API 访问路径及认证密钥。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="baseUrl">服务地址（Base URL）</FieldLabel>
              <Input
                id="baseUrl"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="（非必填）通常配合 openai_compatible 使用，例如 https://api.deepseek.com/v1"
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="apiKey">密钥（加密存储）</FieldLabel>
              <Input
                id="apiKey"
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={initial?.api_key_masked ? `已有配置：${initial.api_key_masked}。填写将覆盖原值` : "sk-..."}
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>参数调优</CardTitle>
          <CardDescription>设置温度、生成长度等推理参数。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <div className="grid gap-4 md:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="temperature">温度（Temperature）</FieldLabel>
                <Input id="temperature" type="number" step="0.1" value={temperature} onChange={(event) => setTemperature(event.target.value)} />
              </Field>
              <Field>
                <FieldLabel htmlFor="maxTokens">最大 Token 数</FieldLabel>
                <Input id="maxTokens" type="number" value={maxTokens} onChange={(event) => setMaxTokens(event.target.value)} />
              </Field>
            </div>

            <Field>
              <FieldLabel htmlFor="extraParams">额外参数（JSON 透传）</FieldLabel>
              <FieldDescription>
                透传给 LLM API 请求体，如 <code>{'{ "stream_options": { "include_usage": true } }'}</code>
              </FieldDescription>
              <Textarea
                id="extraParams"
                className="h-24 font-mono text-sm leading-normal"
                value={extraParamsStr}
                onChange={(event) => setExtraParamsStr(event.target.value)}
                placeholder='{"stream_options": {"include_usage": true}}'
              />
            </Field>

            <Field orientation="horizontal">
              <Checkbox id="isActive" checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
              <FieldContent>
                <FieldLabel htmlFor="isActive">启用此模型配置</FieldLabel>
                <FieldDescription>关闭后该模型不会出现在可用配置列表中。</FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>深度思考配置</CardTitle>
          <CardDescription>为支持推理的模型（如 o1/o3、claude-3.7、gemini-2.5）启用思考链。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field orientation="horizontal">
              <Checkbox id="reasoningEnabled" checked={reasoningEnabled} onCheckedChange={(checked) => setReasoningEnabled(checked === true)} />
              <FieldContent>
                <FieldLabel htmlFor="reasoningEnabled">启用深度思考</FieldLabel>
                <FieldDescription>为支持的模型附加推理强度或思考预算配置。</FieldDescription>
              </FieldContent>
            </Field>

            {reasoningEnabled ? (
              <div className="grid gap-4 md:grid-cols-2">
                <Field>
                  <FieldLabel>推理强度（OpenAI / LiteLLM）</FieldLabel>
                  <Select
                    value={reasoningEffort}
                    onValueChange={(value) => setReasoningEffort((value as "low" | "medium" | "high" | null) ?? "medium")}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="选择推理强度" />
                    </SelectTrigger>
                    <SelectContent>
                      {EFFORT_OPTIONS.map((option) => (
                        <SelectItem key={option} value={option}>
                          {option}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel htmlFor="reasoningBudget">思考预算（Anthropic / Gemini）</FieldLabel>
                  <Input
                    id="reasoningBudget"
                    type="number"
                    value={reasoningBudget}
                    onChange={(event) => setReasoningBudget(event.target.value)}
                    placeholder="8000"
                  />
                </Field>
              </div>
            ) : null}
          </FieldGroup>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => history.back()}>
          取消
        </Button>
        <Button type="submit" disabled={loading || !name.trim() || !model.trim()}>
          {loading ? "提交中..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
