"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { APIToolCreate, APIToolResponse, APIToolUpdate } from "@/types/api";

interface APIToolFormProps {
  initial?: Partial<APIToolResponse>;
  onSubmit: (data: APIToolCreate | APIToolUpdate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const HTTP_METHODS = ["GET", "POST", "PUT", "DELETE"] as const;
const AUTH_TYPES = ["none", "bearer", "api_key", "basic"] as const;
const DATA_TYPES = ["json", "table", "list", "text"] as const;

function parseJson<T>(value: string, fieldName: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`${fieldName} 必须是合法的 JSON`);
  }
}

export function APIToolForm({ initial, onSubmit, loading, submitLabel = "保存" }: APIToolFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [method, setMethod] = useState<"GET" | "POST" | "PUT" | "DELETE">(initial?.method ?? "GET");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [headersText, setHeadersText] = useState(initial?.headers ? JSON.stringify(initial.headers, null, 2) : "");
  const [queryParamsText, setQueryParamsText] = useState(initial?.query_params ? JSON.stringify(initial.query_params, null, 2) : "");
  const [bodyTemplate, setBodyTemplate] = useState(initial?.body_template ?? "");
  const [paramsSchemaText, setParamsSchemaText] = useState(
    initial?.params_schema
      ? JSON.stringify(initial.params_schema, null, 2)
      : JSON.stringify({ type: "object", properties: {}, required: [] }, null, 2)
  );
  const [responseExtract, setResponseExtract] = useState(initial?.response_extract ?? "");
  const [authType, setAuthType] = useState<"none" | "bearer" | "api_key" | "basic">(initial?.auth_type ?? "none");
  const [authConfigText, setAuthConfigText] = useState(initial?.auth_config ? JSON.stringify(initial.auth_config, null, 2) : "");
  const [timeoutSeconds, setTimeoutSeconds] = useState(String(initial?.timeout_seconds ?? 30));
  const [isDataSource, setIsDataSource] = useState(initial?.is_data_source ?? false);
  const [dataType, setDataType] = useState<"json" | "table" | "list" | "text">((initial?.data_type as "json" | "table" | "list" | "text" | null) ?? "json");
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    try {
      const payload: APIToolCreate | APIToolUpdate = {
        name,
        description,
        method,
        url,
        params_schema: parseJson<Record<string, unknown>>(paramsSchemaText, "JSON Schema"),
        auth_type: authType,
        timeout_seconds: parseInt(timeoutSeconds, 10) || 30,
        is_data_source: isDataSource,
        is_active: isActive,
      };

      if (headersText.trim()) payload.headers = parseJson<Record<string, string>>(headersText, "请求头");
      if (queryParamsText.trim()) payload.query_params = parseJson<Record<string, unknown>>(queryParamsText, "查询参数");
      if (bodyTemplate.trim() && !["GET", "DELETE"].includes(method)) payload.body_template = bodyTemplate;
      if (responseExtract.trim()) payload.response_extract = responseExtract.trim();
      if (authType !== "none" && authConfigText.trim()) {
        payload.auth_config = parseJson<Record<string, unknown>>(authConfigText, "认证配置");
      }
      if (isDataSource) {
        payload.data_type = dataType;
      }

      await onSubmit(payload);
    } catch (error: unknown) {
      alert(error instanceof Error ? error.message : "配置格式错误");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-3xl flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>基本信息</CardTitle>
          <CardDescription>定义工具名称、用途和目标地址。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="name">工具名称 *</FieldLabel>
              <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required placeholder="例如：get_realtime_quote" />
            </Field>
            <Field>
              <FieldLabel htmlFor="description">工具描述 *</FieldLabel>
              <Textarea id="description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} required placeholder="告诉模型这个工具什么时候该用、能返回什么。" />
            </Field>
            <div className="grid gap-4 md:grid-cols-[180px_minmax(0,1fr)_160px]">
              <Field>
                <FieldLabel>HTTP 方法</FieldLabel>
                <Select value={method} onValueChange={(value) => setMethod((value as "GET" | "POST" | "PUT" | "DELETE" | null) ?? "GET")}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {HTTP_METHODS.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="url">目标 URL *</FieldLabel>
                <Input id="url" value={url} onChange={(event) => setUrl(event.target.value)} required placeholder="https://api.example.com/stocks/{symbol}" />
              </Field>
              <Field>
                <FieldLabel htmlFor="timeout_seconds">超时（秒）</FieldLabel>
                <Input id="timeout_seconds" value={timeoutSeconds} onChange={(event) => setTimeoutSeconds(event.target.value)} type="number" min={1} max={120} />
              </Field>
            </div>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>请求配置</CardTitle>
          <CardDescription>配置 headers、query 参数和请求体模板。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="headers">请求头（JSON）</FieldLabel>
              <Textarea id="headers" value={headersText} onChange={(event) => setHeadersText(event.target.value)} className="min-h-24 font-mono text-sm" placeholder='{"Accept":"application/json"}' />
            </Field>
            <Field>
              <FieldLabel htmlFor="query_params">查询参数（JSON）</FieldLabel>
              <Textarea id="query_params" value={queryParamsText} onChange={(event) => setQueryParamsText(event.target.value)} className="min-h-24 font-mono text-sm" placeholder='{"market":"cn"}' />
            </Field>
            <Field>
              <FieldLabel htmlFor="body_template">请求体模板</FieldLabel>
              <FieldDescription>仅在 POST / PUT 时生效，占位符使用 <code>{'{param}'}</code>。</FieldDescription>
              <Textarea
                id="body_template"
                value={bodyTemplate}
                onChange={(event) => setBodyTemplate(event.target.value)}
                className="min-h-28 font-mono text-sm"
                placeholder='{"symbol":"{symbol}","limit":{limit}}'
                disabled={method === "GET" || method === "DELETE"}
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>输入与输出</CardTitle>
          <CardDescription>JSON Schema 决定模型如何给这个工具传参。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="params_schema">JSON Schema *</FieldLabel>
              <Textarea
                id="params_schema"
                value={paramsSchemaText}
                onChange={(event) => setParamsSchemaText(event.target.value)}
                className="min-h-40 font-mono text-sm"
                placeholder='{"type":"object","properties":{"symbol":{"type":"string"}},"required":["symbol"]}'
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="response_extract">JSONPath 提取表达式</FieldLabel>
              <FieldDescription>留空表示直接返回整个 JSON 或原始文本。</FieldDescription>
              <Input id="response_extract" value={responseExtract} onChange={(event) => setResponseExtract(event.target.value)} placeholder="$.data" />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>认证与数据源</CardTitle>
          <CardDescription>认证配置只保存环境变量名和非敏感参数。</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel>auth_type</FieldLabel>
              <Select value={authType} onValueChange={(value) => setAuthType((value as "none" | "bearer" | "api_key" | "basic" | null) ?? "none")}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AUTH_TYPES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="auth_config">auth_config（JSON）</FieldLabel>
              <Textarea
                id="auth_config"
                value={authConfigText}
                onChange={(event) => setAuthConfigText(event.target.value)}
                className="min-h-24 font-mono text-sm"
                placeholder={authType === "bearer" ? '{"token_env":"MY_API_TOKEN"}' : authType === "api_key" ? '{"header":"X-API-Key","key_env":"MY_API_KEY"}' : '{"username_env":"API_USER","password_env":"API_PASS"}'}
                disabled={authType === "none"}
              />
            </Field>
            <Field orientation="horizontal">
              <Checkbox id="is_data_source" checked={isDataSource} onCheckedChange={(checked) => setIsDataSource(checked === true)} />
              <FieldContent>
                <FieldLabel htmlFor="is_data_source">标记为数据源工具</FieldLabel>
                <FieldDescription>开启后返回结果会在运行报告里作为 data attachment 收集。</FieldDescription>
              </FieldContent>
            </Field>
            {isDataSource ? (
              <Field>
                <FieldLabel>data_type</FieldLabel>
                <Select value={dataType} onValueChange={(value) => setDataType((value as "json" | "table" | "list" | "text" | null) ?? "json")}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATA_TYPES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            <Field orientation="horizontal">
              <Checkbox id="is_active" checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
              <FieldContent>
                <FieldLabel htmlFor="is_active">启用此 API 工具</FieldLabel>
                <FieldDescription>停用后不会出现在 Agent 可选能力列表中。</FieldDescription>
              </FieldContent>
            </Field>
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
