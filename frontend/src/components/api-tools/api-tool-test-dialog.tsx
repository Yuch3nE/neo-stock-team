import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useTestAPITool } from "@/hooks/use-api-tools";
import type { APIToolResponse, APIToolTestResult } from "@/types/api";

interface APIToolTestDialogProps {
  tool: APIToolResponse | null;
  onClose: () => void;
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson<T>(value: string, fieldName: string): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    throw new Error(`${fieldName} 必须是合法的 JSON`);
  }
}

function inferSchemaFieldType(schema: Record<string, unknown>): SupportedSchemaFieldType {
  const schemaType = schema.type;
  if (schemaType === "string" || schemaType === "number" || schemaType === "integer" || schemaType === "boolean" || schemaType === "object" || schemaType === "array") {
    return schemaType;
  }
  return "string";
}

function getSchemaFields(inputSchema: Record<string, unknown> | null | undefined): SchemaFieldDefinition[] {
  if (!isPlainObject(inputSchema)) return [];
  const properties = inputSchema.properties;
  if (!isPlainObject(properties)) return [];

  const required = new Set(
    Array.isArray(inputSchema.required) ? inputSchema.required.filter((item): item is string => typeof item === "string") : []
  );

  return Object.entries(properties).flatMap(([name, propertySchema]) => {
    if (!isPlainObject(propertySchema)) return [];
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
  if (field.defaultValue === undefined || field.defaultValue === null) return "";
  if (field.type === "object" || field.type === "array") {
    return JSON.stringify(field.defaultValue, null, 2);
  }
  return String(field.defaultValue);
}

function buildArgsFromFields(fields: SchemaFieldDefinition[], values: Record<string, string>): Record<string, unknown> {
  const args: Record<string, unknown> = {};

  for (const field of fields) {
    const rawValue = values[field.name] ?? "";
    if (field.type === "boolean") {
      if (!rawValue) {
        if (field.required) throw new Error(`${field.label} 不能为空`);
        continue;
      }
      args[field.name] = rawValue === "true";
      continue;
    }

    const trimmed = rawValue.trim();
    if (!trimmed) {
      if (field.required) throw new Error(`${field.label} 不能为空`);
      continue;
    }

    if (field.type === "number") {
      const parsed = Number(trimmed);
      if (Number.isNaN(parsed)) throw new Error(`${field.label} 必须是数字`);
      args[field.name] = parsed;
      continue;
    }

    if (field.type === "integer") {
      const parsed = Number(trimmed);
      if (!Number.isInteger(parsed)) throw new Error(`${field.label} 必须是整数`);
      args[field.name] = parsed;
      continue;
    }

    if (field.type === "object") {
      const parsed = parseJson<unknown>(trimmed, field.label);
      if (!isPlainObject(parsed)) throw new Error(`${field.label} 必须是 JSON 对象`);
      args[field.name] = parsed;
      continue;
    }

    if (field.type === "array") {
      const parsed = parseJson<unknown>(trimmed, field.label);
      if (!Array.isArray(parsed)) throw new Error(`${field.label} 必须是 JSON 数组`);
      args[field.name] = parsed;
      continue;
    }

    args[field.name] = trimmed;
  }

  return args;
}

function formatJsonForDisplay(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? String(value);
}

export function APIToolTestDialog({ tool, onClose }: APIToolTestDialogProps) {
  const testTool = useTestAPITool(tool?.id ?? "");
  const [mode, setMode] = useState<"form" | "raw">("form");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [rawArgsText, setRawArgsText] = useState("{}");
  const [result, setResult] = useState<APIToolTestResult | null>(null);

  const schemaFields = useMemo(() => getSchemaFields(tool?.params_schema ?? null), [tool?.params_schema]);

  useEffect(() => {
    if (!tool) return;
    setResult(null);
    setRawArgsText("{}");
    setMode(schemaFields.length ? "form" : "raw");
    setFieldValues(
      Object.fromEntries(schemaFields.map((field) => [field.name, getInitialFieldValue(field)]))
    );
  }, [schemaFields, tool]);

  function updateFieldValue(name: string, value: string) {
    setFieldValues((prev) => ({ ...prev, [name]: value }));
  }

  async function handleTest() {
    if (!tool) return;
    try {
      const args = mode === "raw" ? parseJson<Record<string, unknown>>(rawArgsText, "测试参数") : buildArgsFromFields(schemaFields, fieldValues);
      const response = await testTool.mutateAsync({ args });
      setResult(response);
    } catch (error: unknown) {
      setResult({
        success: false,
        status_code: null,
        latency_ms: null,
        request_url: null,
        request_headers: null,
        request_query_params: null,
        request_body: null,
        response_raw: null,
        response_extracted: null,
        error_message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <Dialog open={!!tool} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>测试 API 工具</DialogTitle>
        </DialogHeader>
        <div className="grid gap-6 py-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="space-y-4">
            <FieldGroup>
              <Field>
                <FieldLabel>参数输入方式</FieldLabel>
                <Select value={mode} onValueChange={(value) => setMode((value as "form" | "raw" | null) ?? "form")}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="form">表单输入</SelectItem>
                    <SelectItem value="raw">原始 JSON</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              {mode === "form" && schemaFields.length ? (
                schemaFields.map((field) => (
                  <Field key={field.name}>
                    <FieldLabel>{field.label}</FieldLabel>
                    {field.description ? <FieldDescription>{field.description}</FieldDescription> : null}
                    {field.enumValues?.length ? (
                      <Select value={fieldValues[field.name] ?? ""} onValueChange={(value) => updateFieldValue(field.name, value ?? "")}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="请选择" />
                        </SelectTrigger>
                        <SelectContent>
                          {field.enumValues.map((item) => (
                            <SelectItem key={`${field.name}-${item}`} value={String(item)}>
                              {String(item)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : field.type === "object" || field.type === "array" ? (
                      <Textarea
                        value={fieldValues[field.name] ?? ""}
                        onChange={(event) => updateFieldValue(field.name, event.target.value)}
                        className="min-h-24 font-mono text-sm"
                        placeholder={field.type === "object" ? "{}" : "[]"}
                      />
                    ) : field.type === "boolean" ? (
                      <Select value={fieldValues[field.name] ?? ""} onValueChange={(value) => updateFieldValue(field.name, value ?? "")}>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder="请选择 true / false" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="true">true</SelectItem>
                          <SelectItem value="false">false</SelectItem>
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        value={fieldValues[field.name] ?? ""}
                        onChange={(event) => updateFieldValue(field.name, event.target.value)}
                        placeholder={field.required ? "必填" : "可选"}
                      />
                    )}
                  </Field>
                ))
              ) : (
                <Field>
                  <FieldLabel htmlFor="raw-args">原始 JSON 参数</FieldLabel>
                  <Textarea
                    id="raw-args"
                    value={rawArgsText}
                    onChange={(event) => setRawArgsText(event.target.value)}
                    className="min-h-28 font-mono text-sm"
                    placeholder='{"symbol":"600519"}'
                  />
                </Field>
              )}
            </FieldGroup>
          </div>

          <div className="space-y-4">
            {result ? (
              <Alert variant={result.success ? "default" : "destructive"}>
                {result.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                <AlertTitle>{result.success ? "测试成功" : "测试失败"}</AlertTitle>
                <AlertDescription>
                  {result.status_code !== null ? <p>HTTP 状态: {result.status_code}</p> : null}
                  {result.latency_ms !== null ? <p>耗时: {result.latency_ms} ms</p> : null}
                  {result.error_message ? <p className="mt-2">{result.error_message}</p> : null}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="space-y-2 rounded-xl border bg-muted/20 p-4">
              <div className="text-sm font-medium">请求预览</div>
              <div className="space-y-2 text-xs">
                <div className="font-mono text-muted-foreground">request_url</div>
                <pre className="overflow-x-auto rounded-md bg-background p-3 text-foreground whitespace-pre-wrap">{result?.request_url ?? "—"}</pre>
                <div className="font-mono text-muted-foreground">request_headers</div>
                <pre className="overflow-x-auto rounded-md bg-background p-3 text-foreground whitespace-pre-wrap">
                  {result?.request_headers ? formatJsonForDisplay(result.request_headers) : "—"}
                </pre>
                <div className="font-mono text-muted-foreground">request_query_params</div>
                <pre className="overflow-x-auto rounded-md bg-background p-3 text-foreground whitespace-pre-wrap">
                  {result?.request_query_params ? formatJsonForDisplay(result.request_query_params) : "—"}
                </pre>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border bg-muted/20 p-4">
              <div className="text-sm font-medium">响应结果</div>
              <div className="space-y-2 text-xs">
                <div className="font-mono text-muted-foreground">response_raw</div>
                <pre className="max-h-40 overflow-auto rounded-md bg-background p-3 text-foreground whitespace-pre-wrap">{result?.response_raw ?? "—"}</pre>
                <div className="font-mono text-muted-foreground">response_extracted</div>
                <pre className="max-h-40 overflow-auto rounded-md bg-background p-3 text-foreground whitespace-pre-wrap">
                  {result?.response_extracted !== undefined && result?.response_extracted !== null ? formatJsonForDisplay(result.response_extracted) : "—"}
                </pre>
              </div>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={testTool.isPending}>
            关闭
          </Button>
          <Button onClick={handleTest} disabled={testTool.isPending}>
            {testTool.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            测试
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
