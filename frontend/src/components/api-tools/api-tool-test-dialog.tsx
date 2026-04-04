import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useTestAPITool } from "@/hooks/use-api-tools";
import type { APIToolInputParam, APIToolResponse, APIToolTestResult } from "@/types/api";

interface APIToolTestDialogProps {
  tool: APIToolResponse | null;
  onClose: () => void;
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

function getInitialFieldValue(field: APIToolInputParam): string {
  if (field.type === "boolean") return field.required ? "false" : "";
  if (field.type === "object") return "{}";
  if (field.type === "array") return "[]";
  return "";
}

function buildArgsFromFields(fields: APIToolInputParam[], values: Record<string, string>): Record<string, unknown> {
  const args: Record<string, unknown> = {};

  for (const field of fields) {
    const rawValue = values[field.name] ?? "";
    const trimmed = rawValue.trim();

    if (field.type === "boolean") {
      if (!trimmed) {
        if (field.required) throw new Error(`${field.name} 不能为空`);
        continue;
      }
      args[field.name] = trimmed === "true";
      continue;
    }

    if (!trimmed) {
      if (field.required) throw new Error(`${field.name} 不能为空`);
      continue;
    }

    if (field.type === "number") {
      const parsed = Number(trimmed);
      if (Number.isNaN(parsed)) throw new Error(`${field.name} 必须是数字`);
      args[field.name] = parsed;
      continue;
    }

    if (field.type === "integer") {
      const parsed = Number(trimmed);
      if (!Number.isInteger(parsed)) throw new Error(`${field.name} 必须是整数`);
      args[field.name] = parsed;
      continue;
    }

    if (field.type === "object") {
      const parsed = parseJson<unknown>(trimmed, field.name);
      if (!isPlainObject(parsed)) throw new Error(`${field.name} 必须是 JSON 对象`);
      args[field.name] = parsed;
      continue;
    }

    if (field.type === "array") {
      const parsed = parseJson<unknown>(trimmed, field.name);
      if (!Array.isArray(parsed)) throw new Error(`${field.name} 必须是 JSON 数组`);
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

function getLocationLabel(location: APIToolInputParam["location"]): string {
  switch (location) {
    case "path":
      return "Path";
    case "query":
      return "Query";
    case "body":
      return "Body";
    case "header":
      return "Header";
    default:
      return location;
  }
}

export function APIToolTestDialog({ tool, onClose }: APIToolTestDialogProps) {
  const testTool = useTestAPITool(tool?.id ?? "");
  const [mode, setMode] = useState<"form" | "raw">("form");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [rawArgsText, setRawArgsText] = useState("{}");
  const [result, setResult] = useState<APIToolTestResult | null>(null);

  const fields = useMemo(() => tool?.input_params ?? [], [tool?.input_params]);

  useEffect(() => {
    if (!tool) return;
    setResult(null);
    setRawArgsText("{}");
    setMode(fields.length ? "form" : "raw");
    setFieldValues(Object.fromEntries(fields.map((field) => [field.name, getInitialFieldValue(field)])));
  }, [fields, tool]);

  function updateFieldValue(name: string, value: string) {
    setFieldValues((prev) => ({ ...prev, [name]: value }));
  }

  async function handleTest() {
    if (!tool) return;
    try {
      const args = mode === "raw" ? parseJson<Record<string, unknown>>(rawArgsText, "测试参数") : buildArgsFromFields(fields, fieldValues);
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
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>测试 API 工具</DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 py-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Card className="self-start">
            <CardHeader>
              <CardTitle>测试参数</CardTitle>
              <CardDescription>按表单填写更直观，遇到复杂对象时也可以切到原始 JSON。</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field>
                  <FieldLabel>参数输入方式</FieldLabel>
                  <Select value={mode} onValueChange={(value) => setMode((value as "form" | "raw" | null) ?? "form")}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="form">表单输入</SelectItem>
                        <SelectItem value="raw">原始 JSON</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>

                {mode === "form" ? (
                  fields.length ? (
                    fields.map((field) => (
                      <Field key={field.name}>
                        <FieldLabel>{field.name}</FieldLabel>
                        <FieldDescription>
                          {field.description?.trim() ? `${field.description} · ` : ""}
                          {getLocationLabel(field.location)}
                          {field.required ? " · 必填" : " · 选填"}
                        </FieldDescription>
                        {field.type === "object" || field.type === "array" ? (
                          <Textarea
                            value={fieldValues[field.name] ?? ""}
                            onChange={(event) => updateFieldValue(field.name, event.target.value)}
                            className="min-h-24 font-mono text-sm"
                            placeholder={field.type === "object" ? "{}" : "[]"}
                          />
                        ) : field.type === "boolean" ? (
                          <Select value={fieldValues[field.name] ?? ""} onValueChange={(value) => updateFieldValue(field.name, value ?? "")}>
                            <SelectTrigger className="w-full">
                              <SelectValue placeholder="请选择 true 或 false" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectGroup>
                                <SelectItem value="true">true</SelectItem>
                                <SelectItem value="false">false</SelectItem>
                              </SelectGroup>
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={fieldValues[field.name] ?? ""}
                            onChange={(event) => updateFieldValue(field.name, event.target.value)}
                            placeholder={field.required ? "请填写必填参数" : "可选参数可留空"}
                          />
                        )}
                      </Field>
                    ))
                  ) : (
                    <Empty className="border border-dashed border-border/70 bg-muted/20 py-10">
                      <EmptyHeader>
                        <EmptyTitle>这个工具暂时没有输入参数</EmptyTitle>
                        <EmptyDescription>可以直接点击测试，验证接口是否能正常返回结果。</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )
                ) : (
                  <Field>
                    <FieldLabel htmlFor="raw-args">原始 JSON 参数</FieldLabel>
                    <Textarea
                      id="raw-args"
                      value={rawArgsText}
                      onChange={(event) => setRawArgsText(event.target.value)}
                      className="min-h-32 font-mono text-sm"
                      placeholder='{"city":"杭州"}'
                    />
                  </Field>
                )}
              </FieldGroup>
            </CardContent>
          </Card>

          <div className="flex min-w-0 flex-col gap-6">
            {result ? (
              <Alert variant={result.success ? "default" : "destructive"}>
                {result.success ? <CheckCircle2 className="size-4" /> : <XCircle className="size-4" />}
                <AlertTitle>{result.success ? "测试成功" : "测试失败"}</AlertTitle>
                <AlertDescription>
                  <div className="flex flex-col gap-1">
                    {result.status_code !== null ? <p>HTTP 状态：{result.status_code}</p> : null}
                    {result.latency_ms !== null ? <p>请求耗时：{result.latency_ms} ms</p> : null}
                    {result.error_message ? <p>{result.error_message}</p> : null}
                  </div>
                </AlertDescription>
              </Alert>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle>请求预览</CardTitle>
                <CardDescription>方便确认最终发出的地址、请求头和请求体。</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-3 text-xs">
                  <div className="font-mono text-muted-foreground">request_url</div>
                  <pre className="overflow-x-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">{result?.request_url ?? "—"}</pre>
                  <div className="font-mono text-muted-foreground">request_headers</div>
                  <pre className="overflow-x-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">
                    {result?.request_headers ? formatJsonForDisplay(result.request_headers) : "—"}
                  </pre>
                  <div className="font-mono text-muted-foreground">request_query_params</div>
                  <pre className="overflow-x-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">
                    {result?.request_query_params ? formatJsonForDisplay(result.request_query_params) : "—"}
                  </pre>
                  <div className="font-mono text-muted-foreground">request_body</div>
                  <pre className="overflow-x-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">
                    {result?.request_body !== undefined && result?.request_body !== null ? formatJsonForDisplay(result.request_body) : "—"}
                  </pre>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>响应结果</CardTitle>
                <CardDescription>同时保留原始返回和系统最终交付给工具的结果。</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-3 text-xs">
                  <div className="font-mono text-muted-foreground">response_raw</div>
                  <pre className="max-h-40 overflow-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">{result?.response_raw ?? "—"}</pre>
                  <div className="font-mono text-muted-foreground">response_extracted</div>
                  <pre className="max-h-40 overflow-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">
                    {result?.response_extracted !== undefined && result?.response_extracted !== null ? formatJsonForDisplay(result.response_extracted) : "—"}
                  </pre>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={testTool.isPending}>
            关闭
          </Button>
          <Button onClick={handleTest} disabled={testTool.isPending}>
            {testTool.isPending ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            开始测试
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
