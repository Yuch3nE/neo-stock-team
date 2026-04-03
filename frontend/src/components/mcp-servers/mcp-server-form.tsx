"use client";

import { CheckCircle2, ChevronDown, ChevronRight, Loader2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useInvokeMCPTool, useTestMCPServer } from "@/hooks/use-mcp-servers";
import type { MCPServerCreate, MCPServerResponse, MCPServerTestResult, MCPServerUpdate, MCPToolInvokeResult } from "@/types/api";

interface MCPServerFormProps {
  initial?: Partial<MCPServerResponse>;
  onSubmit: (data: MCPServerCreate | MCPServerUpdate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

type SupportedSchemaFieldType = "string" | "number" | "integer" | "boolean" | "object" | "array";

interface SchemaFieldDefinition {
  name: string;
  label: string;
  description?: string | null;
  type: SupportedSchemaFieldType;
  required: boolean;
  defaultValue?: unknown;
  enumValues?: Array<string | number | boolean>;
}

function parseJson<T>(value: string, fieldName: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`${fieldName} 必须是合法的 JSON`);
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function inferSchemaFieldType(schema: Record<string, unknown>): SupportedSchemaFieldType {
  const schemaType = schema.type;
  if (schemaType === "string" || schemaType === "number" || schemaType === "integer" || schemaType === "boolean" || schemaType === "object" || schemaType === "array") {
    return schemaType;
  }

  const enumValues = Array.isArray(schema.enum) ? schema.enum : [];
  const sampleValue = enumValues[0];
  if (typeof sampleValue === "number") {
    return Number.isInteger(sampleValue) ? "integer" : "number";
  }
  if (typeof sampleValue === "boolean") {
    return "boolean";
  }
  if (Array.isArray(sampleValue)) {
    return "array";
  }
  if (isPlainObject(sampleValue)) {
    return "object";
  }
  return "string";
}

function getSchemaFields(inputSchema: Record<string, unknown> | null | undefined): SchemaFieldDefinition[] {
  if (!isPlainObject(inputSchema)) {
    return [];
  }

  const properties = inputSchema.properties;
  if (!isPlainObject(properties)) {
    return [];
  }

  const required = new Set(
    Array.isArray(inputSchema.required) ? inputSchema.required.filter((item): item is string => typeof item === "string") : []
  );

  return Object.entries(properties).flatMap(([name, propertySchema]) => {
    if (!isPlainObject(propertySchema)) {
      return [];
    }

    const enumValues = Array.isArray(propertySchema.enum)
      ? propertySchema.enum.filter((item: unknown): item is string | number | boolean => ["string", "number", "boolean"].includes(typeof item))
      : [];

    return [
      {
        name,
        label: typeof propertySchema.title === "string" && propertySchema.title.trim() ? propertySchema.title : name,
        description: typeof propertySchema.description === "string" ? propertySchema.description : null,
        type: inferSchemaFieldType(propertySchema),
        required: required.has(name),
        defaultValue: propertySchema.default,
        enumValues: enumValues.length ? enumValues : undefined,
      },
    ];
  });
}

function getInitialFieldValue(field: SchemaFieldDefinition): string {
  if (field.defaultValue === undefined || field.defaultValue === null) {
    return "";
  }

  if (field.type === "object" || field.type === "array") {
    return JSON.stringify(field.defaultValue, null, 2);
  }

  return String(field.defaultValue);
}

function formatJsonForDisplay(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  const formatted = JSON.stringify(value, null, 2);
  return formatted ?? String(value);
}

function getBriefToolDescription(description: string | null | undefined): string {
  const normalized = (description ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "暂无工具介绍";
  }

  return normalized.length > 36 ? `${normalized.slice(0, 36)}...` : normalized;
}

function buildInvokeArgsFromFields(fields: SchemaFieldDefinition[], values: Record<string, string>): Record<string, unknown> {
  const args: Record<string, unknown> = {};

  for (const field of fields) {
    const rawValue = values[field.name] ?? "";

    if (field.type === "boolean") {
      if (!rawValue) {
        if (field.required) {
          throw new Error(`${field.label} 不能为空`);
        }
        continue;
      }
      args[field.name] = rawValue === "true";
      continue;
    }

    const trimmedValue = rawValue.trim();
    if (!trimmedValue) {
      if (field.required) {
        throw new Error(`${field.label} 不能为空`);
      }
      continue;
    }

    if (field.type === "number") {
      const parsedNumber = Number(trimmedValue);
      if (Number.isNaN(parsedNumber)) {
        throw new Error(`${field.label} 必须是数字`);
      }
      args[field.name] = parsedNumber;
      continue;
    }

    if (field.type === "integer") {
      const parsedInteger = Number(trimmedValue);
      if (!Number.isInteger(parsedInteger)) {
        throw new Error(`${field.label} 必须是整数`);
      }
      args[field.name] = parsedInteger;
      continue;
    }

    if (field.type === "object") {
      const parsedObject = parseJson<unknown>(trimmedValue, field.label);
      if (!isPlainObject(parsedObject)) {
        throw new Error(`${field.label} 必须是 JSON 对象`);
      }
      args[field.name] = parsedObject;
      continue;
    }

    if (field.type === "array") {
      const parsedArray = parseJson<unknown>(trimmedValue, field.label);
      if (!Array.isArray(parsedArray)) {
        throw new Error(`${field.label} 必须是 JSON 数组`);
      }
      args[field.name] = parsedArray;
      continue;
    }

    args[field.name] = trimmedValue;
  }

  return args;
}

export function MCPServerForm({ initial, onSubmit, loading, submitLabel = "保存" }: MCPServerFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [transportType, setTransportType] = useState<"sse" | "streamable_http" | "stdio">(initial?.transport_type ?? "streamable_http");
  const [uri, setUri] = useState(initial?.uri ?? "");
  const [command, setCommand] = useState(initial?.command ?? "");
  const [argsText, setArgsText] = useState(initial?.args ? JSON.stringify(initial.args, null, 2) : "");
  const [headersText, setHeadersText] = useState("");
  const [envText, setEnvText] = useState("");
  const [headersDirty, setHeadersDirty] = useState(false);
  const [envDirty, setEnvDirty] = useState(false);
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [testResult, setTestResult] = useState<MCPServerTestResult | null>(null);
  const [selectedToolName, setSelectedToolName] = useState("");
  const [invokeFieldValues, setInvokeFieldValues] = useState<Record<string, string>>({});
  const [invokeArgsText, setInvokeArgsText] = useState("{}");
  const [invokeResult, setInvokeResult] = useState<MCPToolInvokeResult | null>(null);

  const testServer = useTestMCPServer(initial?.id ?? "");
  const invokeTool = useInvokeMCPTool(initial?.id ?? "", selectedToolName);
  const discoveredTools = useMemo(() => initial?.discovered_tools ?? [], [initial?.discovered_tools]);

  const selectedTool = useMemo(
    () => discoveredTools.find((tool) => tool.name === selectedToolName) ?? null,
    [discoveredTools, selectedToolName]
  );
  const schemaFields = useMemo(() => getSchemaFields(selectedTool?.input_schema ?? null), [selectedTool?.input_schema]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();

    try {
      const payload: MCPServerCreate | MCPServerUpdate = {
        name,
        description: description || undefined,
        transport_type: transportType,
        is_active: isActive,
      };

      if (transportType === "stdio") {
        payload.command = command.trim() || undefined;
        payload.args = argsText.trim() ? parseJson<string[]>(argsText, "命令参数") : undefined;
        if (envDirty) {
          payload.env = envText.trim() ? parseJson<Record<string, string>>(envText, "环境变量") : {};
        }
      } else {
        payload.uri = uri.trim() || undefined;
        if (headersDirty) {
          payload.headers = headersText.trim() ? parseJson<Record<string, string>>(headersText, "请求头") : {};
        }
      }

      await onSubmit(payload);
    } catch (error: unknown) {
      alert(error instanceof Error ? error.message : "配置格式错误");
    }
  }

  async function handleTest() {
    if (!initial?.id) return;
    try {
      const result = await testServer.mutateAsync();
      setTestResult(result);
    } catch (error: unknown) {
      setTestResult({
        success: false,
        tools: [],
        error_message: error instanceof Error ? error.message : "测试失败",
      });
    }
  }

  async function handleInvokeTool() {
    if (!initial?.id || !selectedToolName) return;
    try {
      const args = schemaFields.length > 0 ? buildInvokeArgsFromFields(schemaFields, invokeFieldValues) : invokeArgsText.trim() ? parseJson<Record<string, unknown>>(invokeArgsText, "工具参数") : {};
      const result = await invokeTool.mutateAsync({ args });
      setInvokeResult(result);
    } catch (error: unknown) {
      setInvokeResult({
        success: false,
        duration_ms: 0,
        result: null,
        error_message: error instanceof Error ? error.message : "调试失败",
      });
    }
  }

  useEffect(() => {
    if (schemaFields.length === 0) {
      setInvokeFieldValues({});
      return;
    }

    setInvokeFieldValues(
      Object.fromEntries(schemaFields.map((field) => [field.name, getInitialFieldValue(field)]))
    );
  }, [schemaFields, selectedToolName]);

  useEffect(() => {
    setInvokeResult(null);
  }, [selectedToolName]);

  return (
    <form onSubmit={handleSubmit} className="flex max-w-6xl flex-col gap-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.95fr)] xl:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>基本信息</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="name">服务名称 *</FieldLabel>
                  <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required placeholder="例如：财报 MCP" />
                </Field>
                <Field>
                  <FieldLabel htmlFor="description">说明</FieldLabel>
                  <Input id="description" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="说明这个 MCP 服务主要提供什么能力" />
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>连接配置</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel>传输方式</FieldLabel>
                  <Select value={transportType} onValueChange={(value) => setTransportType((value as "sse" | "streamable_http" | "stdio" | null) ?? "streamable_http")}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="选择传输方式" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="streamable_http">streamable_http</SelectItem>
                      <SelectItem value="sse">sse</SelectItem>
                      <SelectItem value="stdio">stdio</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                {transportType === "stdio" ? (
                  <>
                    <Field>
                      <FieldLabel htmlFor="command">启动命令 *</FieldLabel>
                      <Input id="command" value={command} onChange={(event) => setCommand(event.target.value)} required placeholder="例如：uvx mcp-server" />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="args">命令参数（JSON 数组）</FieldLabel>
                      <Textarea id="args" className="h-24 font-mono text-sm" value={argsText} onChange={(event) => setArgsText(event.target.value)} placeholder='["--port", "3001"]' />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="env">环境变量（JSON）</FieldLabel>
                      <FieldDescription>
                        {initial?.has_env ? "已有加密环境变量，重新填写将覆盖；输入 {} 可清空。" : "可选，运行 stdio 服务时注入。"}
                      </FieldDescription>
                      <Textarea
                        id="env"
                        className="h-24 font-mono text-sm"
                        value={envText}
                        onChange={(event) => {
                          setEnvText(event.target.value);
                          setEnvDirty(true);
                        }}
                        placeholder='{"API_KEY": "xxx"}'
                      />
                    </Field>
                  </>
                ) : (
                  <>
                    <Field>
                      <FieldLabel htmlFor="uri">服务地址 *</FieldLabel>
                      <Input id="uri" value={uri} onChange={(event) => setUri(event.target.value)} required placeholder="例如：http://localhost:3001/mcp" />
                    </Field>
                    <Field>
                      <FieldLabel htmlFor="headers">请求头（JSON）</FieldLabel>
                      <FieldDescription>
                        {initial?.has_headers ? "已有加密请求头，重新填写将覆盖；输入 {} 可清空。" : "可选，用于认证或网关透传。"}
                      </FieldDescription>
                      <Textarea
                        id="headers"
                        className="h-24 font-mono text-sm"
                        value={headersText}
                        onChange={(event) => {
                          setHeadersText(event.target.value);
                          setHeadersDirty(true);
                        }}
                        placeholder='{"Authorization": "Bearer xxx"}'
                      />
                    </Field>
                  </>
                )}

                <Field orientation="horizontal">
                  <Checkbox id="isActive" checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
                  <FieldContent>
                    <FieldLabel htmlFor="isActive">启用此 MCP 服务</FieldLabel>
                    <FieldDescription>关闭后不会出现在 Agent 的可选服务列表里。</FieldDescription>
                  </FieldContent>
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
        </div>

        {initial?.id ? (
          <Card className="xl:col-start-2 xl:row-span-3 xl:sticky xl:top-8">
            <CardHeader>
              <CardTitle>测试与工具调试</CardTitle>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <div className="flex flex-col gap-3">
                  <Button type="button" onClick={handleTest} disabled={testServer.isPending} className="w-full sm:w-auto">
                    {testServer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    测试并发现工具
                  </Button>
                  <div className="text-sm text-muted-foreground">保存后可反复测试，并刷新当前服务的工具快照。</div>
                </div>

                {testResult ? (
                  <Alert variant={testResult.success ? "default" : "destructive"}>
                    {testResult.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    <AlertTitle>{testResult.success ? "测试成功" : "测试失败"}</AlertTitle>
                    <AlertDescription>
                      {testResult.success ? <p>已发现 {testResult.tools.length} 个工具。</p> : null}
                      {testResult.error_message ? <p className="mt-2">{testResult.error_message}</p> : null}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <Field>
                  <FieldLabel>已发现工具</FieldLabel>
                  {discoveredTools.length ? (
                    <div className="space-y-3 rounded-md border p-3">
                      <div className="max-h-72 overflow-auto rounded-md border">
                        {discoveredTools.map((tool) => {
                          const expanded = selectedToolName === tool.name;

                          return (
                            <div key={tool.name} className="border-b last:border-b-0">
                              <button
                                type="button"
                                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-muted/40"
                                aria-expanded={selectedToolName === tool.name}
                                onClick={() => {
                                  setSelectedToolName((previous) => (previous === tool.name ? "" : tool.name));
                                }}
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-foreground">{tool.name}</div>
                                  <div className="truncate text-xs text-muted-foreground">{getBriefToolDescription(tool.description)}</div>
                                </div>
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  <span>{selectedToolName === tool.name ? "收起介绍" : "展开介绍"}</span>
                                  {expanded ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                                </div>
                              </button>

                              {expanded ? (
                                <div className="space-y-2 border-t bg-muted/20 p-3 text-sm text-muted-foreground">
                                  <div>{tool.description || "这个工具没有额外说明。"}</div>
                                  {tool.input_schema ? (
                                    <div className="max-h-56 overflow-auto rounded-md border bg-muted/30">
                                      <pre className="whitespace-pre-wrap break-all p-3 text-xs">{formatJsonForDisplay(tool.input_schema)}</pre>
                                    </div>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>

                      {selectedTool ? schemaFields.length > 0 ? (
                        <div className="space-y-3">
                          <div className="text-sm text-muted-foreground">根据工具定义自动生成参数表单。</div>
                          {schemaFields.map((field) => {
                            const fieldId = `invoke-field-${field.name}`;
                            const currentValue = invokeFieldValues[field.name] ?? "";

                            if (field.enumValues?.length || field.type === "boolean") {
                              const options = field.enumValues?.length ? field.enumValues.map((item) => String(item)) : ["true", "false"];

                              return (
                                <Field key={field.name}>
                                  <FieldLabel htmlFor={fieldId}>
                                    {field.label}
                                    {field.required ? " *" : ""}
                                  </FieldLabel>
                                  {field.description ? <FieldDescription>{field.description}</FieldDescription> : null}
                                  <Select
                                    value={currentValue || "__unset__"}
                                    onValueChange={(value) => {
                                      const nextValue = value ?? "__unset__";
                                      setInvokeFieldValues((previous) => ({
                                        ...previous,
                                        [field.name]: nextValue === "__unset__" ? "" : nextValue,
                                      }));
                                    }}
                                  >
                                    <SelectTrigger id={fieldId} className="w-full">
                                      <SelectValue placeholder={field.required ? "请选择" : "可不填写"} />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {!field.required ? <SelectItem value="__unset__">不填写</SelectItem> : null}
                                      {options.map((option) => (
                                        <SelectItem key={option} value={option}>
                                          {field.type === "boolean" ? (option === "true" ? "是" : "否") : option}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </Field>
                              );
                            }

                            if (field.type === "object" || field.type === "array") {
                              return (
                                <Field key={field.name}>
                                  <FieldLabel htmlFor={fieldId}>
                                    {field.label}
                                    {field.required ? " *" : ""}
                                  </FieldLabel>
                                  {field.description ? <FieldDescription>{field.description}</FieldDescription> : null}
                                  <Textarea
                                    id={fieldId}
                                    className="h-24 font-mono text-sm"
                                    value={currentValue}
                                    onChange={(event) => {
                                      setInvokeFieldValues((previous) => ({
                                        ...previous,
                                        [field.name]: event.target.value,
                                      }));
                                    }}
                                    placeholder={field.type === "array" ? '["value"]' : '{"key": "value"}'}
                                  />
                                </Field>
                              );
                            }

                            return (
                              <Field key={field.name}>
                                <FieldLabel htmlFor={fieldId}>
                                  {field.label}
                                  {field.required ? " *" : ""}
                                </FieldLabel>
                                {field.description ? <FieldDescription>{field.description}</FieldDescription> : null}
                                <Input
                                  id={fieldId}
                                  type={field.type === "number" || field.type === "integer" ? "number" : "text"}
                                  step={field.type === "integer" ? "1" : field.type === "number" ? "any" : undefined}
                                  value={currentValue}
                                  onChange={(event) => {
                                    setInvokeFieldValues((previous) => ({
                                      ...previous,
                                      [field.name]: event.target.value,
                                    }));
                                  }}
                                  placeholder={field.type === "number" || field.type === "integer" ? "请输入数值" : "请输入参数值"}
                                />
                              </Field>
                            );
                          })}
                        </div>
                      ) : (
                        <Field>
                          <FieldLabel htmlFor="invoke-args">工具参数（JSON）</FieldLabel>
                          <Textarea
                            id="invoke-args"
                            className="h-28 font-mono text-sm"
                            value={invokeArgsText}
                            onChange={(event) => setInvokeArgsText(event.target.value)}
                            placeholder='{"symbol": "600519"}'
                          />
                        </Field>
                      ) : (
                        <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">从上方列表选择一个工具后，再填写参数并调试。</div>
                      )}

                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Button type="button" onClick={handleInvokeTool} disabled={invokeTool.isPending || !selectedToolName}>
                          {invokeTool.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                          调试工具
                        </Button>
                        {invokeResult ? <span className="text-sm text-muted-foreground">耗时 {invokeResult.duration_ms} ms</span> : null}
                      </div>

                      {invokeResult ? (
                        <Alert variant={invokeResult.success ? "default" : "destructive"}>
                          {invokeResult.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                          <AlertTitle>{invokeResult.success ? "调试成功" : "调试失败"}</AlertTitle>
                          <AlertDescription>
                            {invokeResult.error_message ? <p className="mb-2">{invokeResult.error_message}</p> : null}
                            <div className="max-h-80 overflow-auto rounded-md border bg-background">
                              <pre className="whitespace-pre-wrap break-all p-3 text-xs">{formatJsonForDisplay(invokeResult.result)}</pre>
                            </div>
                          </AlertDescription>
                        </Alert>
                      ) : null}
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground">还没有工具快照，先点击“测试并发现工具”。</div>
                  )}
                </Field>
              </FieldGroup>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => history.back()}>
          取消
        </Button>
        <Button type="submit" disabled={loading || !name.trim()}>
          {loading ? "保存中…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
