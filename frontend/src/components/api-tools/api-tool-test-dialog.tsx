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
import { useTestAPITool, useTestDraftAPITool } from "@/hooks/use-api-tools";
import type { APIToolCreate, APIToolInputParam, APIToolResponse, APIToolTestResult } from "@/types/api";

import { createFailedTestResult, getRequestPreviewItems, getResponsePreviewItems } from "./api-tool-test-result-presenter";

interface APIToolTestDialogProps {
  tool: APIToolResponse | null;
  draftTool?: APIToolCreate | null;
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

export function APIToolTestDialog({ tool, draftTool = null, onClose }: APIToolTestDialogProps) {
  const savedToolTest = useTestAPITool(tool?.id ?? "");
  const draftToolTest = useTestDraftAPITool();
  const [mode, setMode] = useState<"form" | "raw">("form");
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [rawArgsText, setRawArgsText] = useState("{}");
  const [result, setResult] = useState<APIToolTestResult | null>(null);
  const activeTool = tool ?? draftTool;
  const isPending = savedToolTest.isPending || draftToolTest.isPending;

  const fields = useMemo(() => activeTool?.input_params ?? [], [activeTool?.input_params]);

  useEffect(() => {
    if (!activeTool) return;
    setResult(null);
    setRawArgsText("{}");
    setMode(fields.length ? "form" : "raw");
    setFieldValues(Object.fromEntries(fields.map((field) => [field.name, getInitialFieldValue(field)])));
  }, [activeTool, fields]);

  function updateFieldValue(name: string, value: string) {
    setFieldValues((prev) => ({ ...prev, [name]: value }));
  }

  async function handleTest() {
    if (!activeTool) return;
    try {
      const args = mode === "raw" ? parseJson<Record<string, unknown>>(rawArgsText, "测试参数") : buildArgsFromFields(fields, fieldValues);
      const response = tool?.id
        ? await savedToolTest.mutateAsync({ args })
        : await draftToolTest.mutateAsync({
            tool: activeTool as APIToolCreate,
            args,
          });
      setResult(response);
    } catch (error: unknown) {
      setResult(createFailedTestResult(error instanceof Error ? error.message : String(error)));
    }
  }

  return (
    <Dialog open={!!activeTool} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle>接口验证</DialogTitle>
        </DialogHeader>

        <div className="grid gap-6 py-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <Card className="self-start">
            <CardHeader>
              <CardTitle>测试参数</CardTitle>
              <CardDescription>建议先用表单快速验证；如果参数结构比较复杂，再切到高级模式补原始 JSON。</CardDescription>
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
                        <SelectItem value="raw">高级模式（原始 JSON）</SelectItem>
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
                <CardDescription>这里展示最终发出的请求内容，包括请求地址、请求头、查询参数和请求体，方便你确认参数位置和认证信息是否正确。</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-3 text-xs">
                  {getRequestPreviewItems(result).map((item) => (
                    <div key={item.label} className="flex flex-col gap-2">
                      <div className="font-medium text-muted-foreground">{item.label}</div>
                      <pre className="overflow-x-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">{item.value}</pre>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>响应结果</CardTitle>
                <CardDescription>同时保留接口的原始响应，以及系统最终会交给助手使用的最终结果。</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-col gap-3 text-xs">
                  {getResponsePreviewItems(result).map((item) => (
                    <div key={item.label} className="flex flex-col gap-2">
                      <div className="font-medium text-muted-foreground">{item.label}</div>
                      <pre className="max-h-40 overflow-auto rounded-md bg-muted/30 p-3 whitespace-pre-wrap break-all">{item.value}</pre>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            关闭
          </Button>
          <Button onClick={handleTest} disabled={isPending}>
            {isPending ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            开始测试
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
