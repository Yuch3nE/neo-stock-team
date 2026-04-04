"use client";

import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type {
  APIToolAuthType,
  APIToolCreate,
  APIToolDataType,
  APIToolExample,
  APIToolFillMode,
  APIToolInputParam,
  APIToolMethod,
  APIToolOutputParam,
  APIToolRequestContentType,
  APIToolResponse,
  APIToolUpdate,
  APIToolValueType,
} from "@/types/api";

import { APIToolTestDialog } from "./api-tool-test-dialog";

interface APIToolFormProps {
  initial?: Partial<APIToolResponse>;
  onSubmit: (data: APIToolCreate | APIToolUpdate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

type ApiKeyPlacement = "header" | "query";
type FormSectionId = "tool-info" | "input-params" | "output-params" | "advanced-settings";
type FormFieldKey =
  | "name"
  | "description"
  | "serviceBase"
  | "endpointPath"
  | "timeoutSeconds"
  | "bearerTokenEnv"
  | "apiKeyEnv"
  | "apiKeyName"
  | "basicUsernameEnv"
  | "basicPasswordEnv"
  | "dataType";
type FormFieldErrors = Partial<Record<FormFieldKey, string>>;
type InputParamError = Partial<Record<"row" | "name" | "location", string>>;
type OutputParamError = {
  row?: string;
  name?: string;
  type?: string;
  children: OutputParamError[];
};
type ExampleError = Partial<Record<"row" | "query" | "input_param" | "value", string>>;

const FORM_SECTIONS: Array<{ id: FormSectionId; label: string }> = [
  { id: "tool-info", label: "工具信息" },
  { id: "input-params", label: "输入参数" },
  { id: "output-params", label: "返回结果" },
  { id: "advanced-settings", label: "高级配置" },
];

const HTTP_METHOD_OPTIONS: Array<{ value: APIToolMethod; label: string }> = [
  { value: "GET", label: "GET" },
  { value: "POST", label: "POST" },
  { value: "PUT", label: "PUT" },
  { value: "DELETE", label: "DELETE" },
];

const REQUEST_CONTENT_TYPE_OPTIONS: Array<{ value: APIToolRequestContentType; label: string }> = [
  { value: "application/json", label: "application/json" },
];

const INPUT_TYPE_OPTIONS: Array<{ value: APIToolValueType; label: string }> = [
  { value: "string", label: "String" },
  { value: "number", label: "Number" },
  { value: "integer", label: "Integer" },
  { value: "boolean", label: "Boolean" },
  { value: "object", label: "Object" },
  { value: "array", label: "Array" },
];

const INPUT_LOCATION_OPTIONS: Array<{ value: APIToolInputParam["location"]; label: string }> = [
  { value: "path", label: "Path" },
  { value: "query", label: "Query" },
  { value: "body", label: "Body" },
  { value: "header", label: "Header" },
];

const FILL_MODE_OPTIONS: Array<{ value: APIToolFillMode; label: string }> = [
  { value: "llm", label: "大模型识别" },
];

const AUTH_TYPE_OPTIONS: Array<{ value: APIToolAuthType; label: string }> = [
  { value: "none", label: "无需认证" },
  { value: "bearer", label: "Bearer Token" },
  { value: "api_key", label: "API Key" },
  { value: "basic", label: "Basic Auth" },
];

const DATA_TYPE_OPTIONS: Array<{ value: APIToolDataType; label: string }> = [
  { value: "json", label: "JSON" },
  { value: "table", label: "表格" },
  { value: "list", label: "列表" },
  { value: "text", label: "文本" },
];

const REQUIRED_OPTIONS: Array<{ value: "required" | "optional"; label: string }> = [
  { value: "required", label: "必填" },
  { value: "optional", label: "可选" },
];

const API_KEY_PLACEMENT_OPTIONS: Array<{ value: ApiKeyPlacement; label: string }> = [
  { value: "header", label: "Header" },
  { value: "query", label: "Query" },
];

function createInputParam(): APIToolInputParam {
  return {
    name: "",
    description: "",
    type: "string",
    location: "query",
    required: true,
    fill_mode: "llm",
  };
}

function createOutputParam(): APIToolOutputParam {
  return {
    name: "",
    description: "",
    type: "string",
    children: [],
  };
}

function createExample(defaultInputParam = ""): APIToolExample {
  return {
    query: "",
    input_param: defaultInputParam,
    value: "",
  };
}

function cloneOutputParams(params: APIToolOutputParam[] | null | undefined): APIToolOutputParam[] {
  return (params ?? []).map((item) => ({
    ...item,
    description: item.description ?? "",
    children: cloneOutputParams(item.children),
  }));
}

function splitUrlParts(url: string | null | undefined): { serviceBase: string; endpointPath: string } {
  const value = url?.trim() ?? "";
  if (!value) return { serviceBase: "", endpointPath: "" };

  try {
    const parsed = new URL(value);
    return {
      serviceBase: `${parsed.protocol}//${parsed.host}`,
      endpointPath: `${parsed.pathname}${parsed.search}` || "",
    };
  } catch {
    const match = value.match(/^(https?:\/\/[^/]+)(\/.*)?$/i);
    if (match) {
      return {
        serviceBase: match[1] ?? "",
        endpointPath: match[2] ?? "",
      };
    }

    return {
      serviceBase: value,
      endpointPath: "",
    };
  }
}

function composeUrl(serviceBase: string, endpointPath: string): string {
  const base = serviceBase.trim().replace(/\/+$/, "");
  const path = endpointPath.trim();
  if (!base) return path;
  if (!path) return base;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

function extractPlaceholderNames(url: string): string[] {
  return Array.from(url.matchAll(/\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g), (match) => match[1]);
}

function buildAuthConfig(params: {
  authType: APIToolAuthType;
  bearerTokenEnv: string;
  apiKeyEnv: string;
  apiKeyPlacement: ApiKeyPlacement;
  apiKeyName: string;
  basicUsernameEnv: string;
  basicPasswordEnv: string;
}): Record<string, unknown> | undefined {
  const {
    authType,
    bearerTokenEnv,
    apiKeyEnv,
    apiKeyPlacement,
    apiKeyName,
    basicUsernameEnv,
    basicPasswordEnv,
  } = params;

  if (authType === "none") return undefined;

  if (authType === "bearer") {
    if (!bearerTokenEnv.trim()) {
      throw new Error("请填写 Bearer Token 对应的环境变量名。");
    }
    return { token_env: bearerTokenEnv.trim() };
  }

  if (authType === "api_key") {
    if (!apiKeyEnv.trim()) {
      throw new Error("请填写 API Key 对应的环境变量名。");
    }
    if (!apiKeyName.trim()) {
      throw new Error("请填写 API Key 的传递字段名称。");
    }
    return apiKeyPlacement === "query"
      ? {
          key_env: apiKeyEnv.trim(),
          query_param: apiKeyName.trim(),
        }
      : {
          key_env: apiKeyEnv.trim(),
          header: apiKeyName.trim(),
        };
  }

  if (!basicUsernameEnv.trim() || !basicPasswordEnv.trim()) {
    throw new Error("请填写 Basic Auth 的用户名和密码环境变量名。");
  }
  return {
    username_env: basicUsernameEnv.trim(),
    password_env: basicPasswordEnv.trim(),
  };
}

function updateOutputParamAtPath(
  params: APIToolOutputParam[],
  path: number[],
  updater: (param: APIToolOutputParam) => APIToolOutputParam
): APIToolOutputParam[] {
  const [current, ...rest] = path;

  return params.map((item, index) => {
    if (index !== current) return item;
    if (rest.length === 0) return updater(item);
    return {
      ...item,
      children: updateOutputParamAtPath(item.children, rest, updater),
    };
  });
}

function removeOutputParamAtPath(params: APIToolOutputParam[], path: number[]): APIToolOutputParam[] {
  const [current, ...rest] = path;
  if (rest.length === 0) return params.filter((_, index) => index !== current);

  return params.map((item, index) => {
    if (index !== current) return item;
    return {
      ...item,
      children: removeOutputParamAtPath(item.children, rest),
    };
  });
}

function getOutputDepthPadding(depth: number): string {
  if (depth === 0) return "";
  if (depth === 1) return "ml-4 border-l pl-4";
  if (depth === 2) return "ml-8 border-l pl-4";
  return "ml-12 border-l pl-4";
}

function getOptionLabel<T extends string>(
  options: Array<{ value: T; label: string }>,
  value: T
): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

function SelectTriggerLabel({
  label,
  placeholder,
}: {
  label?: string | null;
  placeholder?: string;
}) {
  return (
    <span className={cn("truncate text-left", !label && "text-muted-foreground")}>
      {label ?? placeholder ?? ""}
    </span>
  );
}

function trimOutputParams(params: APIToolOutputParam[]): APIToolOutputParam[] {
  return params.map((item) => ({
    ...item,
    name: item.name.trim(),
    description: item.description?.trim() ? item.description.trim() : "",
    children: trimOutputParams(item.children),
  }));
}

function createEmptyOutputErrors(params: APIToolOutputParam[]): OutputParamError[] {
  return params.map((item) => ({
    children: createEmptyOutputErrors(item.children),
  }));
}

function validateOutputParams(params: APIToolOutputParam[]): { errors: OutputParamError[]; hasError: boolean } {
  let hasError = false;
  const errors: OutputParamError[] = params.map((param) => ({
    children: createEmptyOutputErrors(param.children),
  }));

  const seenNames = new Map<string, number>();

  params.forEach((param, index) => {
    const trimmedName = param.name.trim();
    if (!trimmedName) {
      errors[index].name = "请填写返回字段名称。";
      errors[index].row = "返回字段需要填写名称，助手才能理解结果结构。";
      hasError = true;
    } else {
      const previousIndex = seenNames.get(trimmedName);
      if (previousIndex !== undefined) {
        const message = `返回字段名重复：${trimmedName}`;
        errors[index].name = message;
        errors[index].row = message;
        errors[previousIndex].name = message;
        errors[previousIndex].row = message;
        hasError = true;
      } else {
        seenNames.set(trimmedName, index);
      }
    }

    if (param.children.length && param.type !== "object") {
      errors[index].type = "只有对象类型才能继续添加子字段。";
      errors[index].row = "当前字段包含子字段，请把类型改成 Object。";
      hasError = true;
    }

    const childValidation = validateOutputParams(param.children);
    errors[index].children = childValidation.errors;
    if (childValidation.hasError) {
      hasError = true;
    }
  });

  return { errors, hasError };
}

interface OutputParamEditorProps {
  params: APIToolOutputParam[];
  errors: OutputParamError[];
  depth?: number;
  onChange: (params: APIToolOutputParam[]) => void;
}

function OutputParamEditor({ params, errors, depth = 0, onChange }: OutputParamEditorProps) {
  if (!params.length) return null;

  return (
    <div className={cn("flex flex-col gap-3", getOutputDepthPadding(depth))}>
      {params.map((param, index) => {
        const path = [index];
        const paramError = errors[index] ?? { children: [] };
        return (
          <div key={`${depth}-${index}`} className="flex flex-col gap-4 rounded-lg border border-border/60 bg-muted/10 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Badge variant="outline">字段 {index + 1}</Badge>
                <Badge variant="secondary">{getOptionLabel(INPUT_TYPE_OPTIONS, param.type)}</Badge>
              </div>
              <Button type="button" variant="ghost" size="icon-sm" onClick={() => onChange(removeOutputParamAtPath(params, path))}>
                <Trash2 />
                <span className="sr-only">删除字段</span>
              </Button>
            </div>

            <FieldError>{paramError.row}</FieldError>

            <div className="grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)]">
              <Field data-invalid={!!paramError.name}>
                <FieldLabel>字段名称</FieldLabel>
                <Input
                  value={param.name}
                  onChange={(event) =>
                    onChange(updateOutputParamAtPath(params, path, (current) => ({ ...current, name: event.target.value })))
                  }
                  aria-invalid={!!paramError.name}
                  placeholder="例如：attractions"
                />
                <FieldError>{paramError.name}</FieldError>
              </Field>
              <Field>
                <FieldLabel>字段说明</FieldLabel>
                <Input
                  value={param.description ?? ""}
                  onChange={(event) =>
                    onChange(updateOutputParamAtPath(params, path, (current) => ({ ...current, description: event.target.value })))
                  }
                  placeholder="例如：景点列表及详情"
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
              <Field data-invalid={!!paramError.type}>
                <FieldLabel>类型</FieldLabel>
                <Select
                  value={param.type}
                  onValueChange={(value) =>
                    onChange(
                      updateOutputParamAtPath(params, path, (current) => ({
                        ...current,
                        type: (value as APIToolValueType | null) ?? "string",
                        children: value === "object" ? current.children : [],
                      }))
                    )
                  }
                >
                  <SelectTrigger className="w-full" aria-invalid={!!paramError.type}>
                    <SelectTriggerLabel label={getOptionLabel(INPUT_TYPE_OPTIONS, param.type)} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {INPUT_TYPE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldError>{paramError.type}</FieldError>
              </Field>
              <div className="flex items-end">
                <div className="rounded-lg border border-dashed border-border/60 bg-background/70 px-3 py-2 text-sm text-muted-foreground">
                  {param.type === "object" ? "对象类型支持继续补充子字段，适合描述嵌套返回结构。" : "简单字段保留名称、说明和类型即可，结构会更清晰。"}
                </div>
              </div>
            </div>

            {param.type === "object" ? (
              <div className="flex flex-col gap-3 rounded-lg border border-dashed border-border/60 bg-background/60 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <div className="text-sm font-medium">子字段</div>
                    <p className="text-sm text-muted-foreground">对象类型可以继续补充内部字段，方便后续调试和说明返回结构。</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      onChange(
                        updateOutputParamAtPath(params, path, (current) => ({
                          ...current,
                          children: [...current.children, createOutputParam()],
                        }))
                      )
                    }
                  >
                    <Plus data-icon="inline-start" />
                    添加子字段
                  </Button>
                </div>

                {param.children.length ? (
                  <OutputParamEditor
                    params={param.children}
                    errors={paramError.children}
                    depth={depth + 1}
                    onChange={(children) =>
                      onChange(updateOutputParamAtPath(params, path, (current) => ({ ...current, children })))
                    }
                  />
                ) : (
                  <Empty className="border border-dashed border-border/70 bg-muted/20 py-8">
                    <EmptyHeader>
                      <EmptyTitle>还没有子字段</EmptyTitle>
                      <EmptyDescription>如果这个结果是一个对象，可以继续补充它包含的关键字段。</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

export function APIToolForm({ initial, onSubmit, loading, submitLabel = "保存设置" }: APIToolFormProps) {
  const initialUrlParts = splitUrlParts(initial?.url);
  const initialAuthConfig = initial?.auth_config ?? {};

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [method, setMethod] = useState<APIToolMethod>(initial?.method ?? "GET");
  const [requestContentType, setRequestContentType] = useState<APIToolRequestContentType>(initial?.request_content_type ?? "application/json");
  const [serviceBase, setServiceBase] = useState(initialUrlParts.serviceBase);
  const [endpointPath, setEndpointPath] = useState(initialUrlParts.endpointPath);
  const [inputParams, setInputParams] = useState<APIToolInputParam[]>(
    initial?.input_params?.map((item) => ({
      ...item,
      description: item.description ?? "",
    })) ?? []
  );
  const [outputParams, setOutputParams] = useState<APIToolOutputParam[]>(cloneOutputParams(initial?.output_params));
  const [examples, setExamples] = useState<APIToolExample[]>(
    initial?.examples?.map((item) => ({
      ...item,
    })) ?? []
  );
  const [authType, setAuthType] = useState<APIToolAuthType>(initial?.auth_type ?? "none");
  const [bearerTokenEnv, setBearerTokenEnv] = useState(String(initialAuthConfig.token_env ?? ""));
  const [apiKeyEnv, setApiKeyEnv] = useState(String(initialAuthConfig.key_env ?? ""));
  const [apiKeyPlacement, setApiKeyPlacement] = useState<ApiKeyPlacement>(initialAuthConfig.query_param ? "query" : "header");
  const [apiKeyName, setApiKeyName] = useState(String(initialAuthConfig.query_param ?? initialAuthConfig.header ?? "X-API-Key"));
  const [basicUsernameEnv, setBasicUsernameEnv] = useState(String(initialAuthConfig.username_env ?? ""));
  const [basicPasswordEnv, setBasicPasswordEnv] = useState(String(initialAuthConfig.password_env ?? ""));
  const [timeoutSeconds, setTimeoutSeconds] = useState(String(initial?.timeout_seconds ?? 30));
  const [isDataSource, setIsDataSource] = useState(initial?.is_data_source ?? false);
  const [dataType, setDataType] = useState<APIToolDataType>((initial?.data_type as APIToolDataType | null) ?? "json");
  const [isActive, setIsActive] = useState(initial?.is_active ?? true);
  const [formError, setFormError] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<FormSectionId>("tool-info");
  const [draftTool, setDraftTool] = useState<APIToolCreate | null>(null);
  const [hasValidated, setHasValidated] = useState(false);

  const fullUrl = composeUrl(serviceBase, endpointPath);
  const inputParamNames = useMemo(() => inputParams.map((item) => item.name).filter(Boolean), [inputParams]);
  const pathParamNames = useMemo(
    () => inputParams.filter((item) => item.location === "path").map((item) => item.name).filter(Boolean),
    [inputParams]
  );
  const placeholderNames = useMemo(() => extractPlaceholderNames(fullUrl), [fullUrl]);
  const hasBodyParamConflict = (method === "GET" || method === "DELETE") && inputParams.some((item) => item.location === "body");
  const hasPathMismatch =
    pathParamNames.length > 0 ||
    placeholderNames.length > 0
      ? [...pathParamNames].sort().join("|") !== [...placeholderNames].sort().join("|")
      : false;
  const normalizedInputNames = useMemo(
    () => inputParams.map((item) => item.name.trim()).filter(Boolean),
    [inputParams]
  );
  const validationState = useMemo(() => {
    const fieldErrors: FormFieldErrors = {};
    const inputParamErrors: InputParamError[] = inputParams.map(() => ({}));
    const exampleErrors: ExampleError[] = examples.map(() => ({}));
    const trimmedOutputParams = trimOutputParams(outputParams);
    const outputValidation = validateOutputParams(trimmedOutputParams);
    const summary: string[] = [];

    if (!name.trim()) fieldErrors.name = "请填写工具名称。";
    if (!description.trim()) fieldErrors.description = "请填写工具说明。";
    if (!serviceBase.trim()) fieldErrors.serviceBase = "请填写服务地址。";
    if (!endpointPath.trim()) fieldErrors.endpointPath = "请填写接口路径。";

    const fullUrlValue = composeUrl(serviceBase, endpointPath);
    if (serviceBase.trim() && endpointPath.trim()) {
      try {
        new URL(fullUrlValue);
      } catch {
        fieldErrors.endpointPath = "服务地址和接口路径拼接后不是合法 URL。";
      }
    }

    const parsedTimeout = Number(timeoutSeconds);
    if (!Number.isInteger(parsedTimeout) || parsedTimeout < 1 || parsedTimeout > 120) {
      fieldErrors.timeoutSeconds = "超时时间必须是 1 到 120 之间的整数。";
    }

    const seenNames = new Map<string, number>();
    inputParams.forEach((item, index) => {
      const trimmedName = item.name.trim();
      if (!trimmedName) {
        inputParamErrors[index].name = "请输入参数名称。";
        inputParamErrors[index].row = "输入参数需要填写名称。";
      } else {
        const previousIndex = seenNames.get(trimmedName);
        if (previousIndex !== undefined) {
          const message = `输入参数名重复：${trimmedName}`;
          inputParamErrors[index].name = message;
          inputParamErrors[index].row = message;
          inputParamErrors[previousIndex].name = message;
          inputParamErrors[previousIndex].row = message;
        } else {
          seenNames.set(trimmedName, index);
        }
      }

      if ((method === "GET" || method === "DELETE") && item.location === "body") {
        inputParamErrors[index].location = "当前请求方式不能使用 Body 参数。";
        inputParamErrors[index].row = "GET / DELETE 请求只能使用 Path、Query 或 Header 参数。";
      }
    });

    if (hasPathMismatch) {
      fieldErrors.endpointPath = "接口路径里的占位符需要和 Path 参数完全一致。";
      inputParams.forEach((item, index) => {
        if (item.location === "path") {
          inputParamErrors[index].location = "请检查接口路径占位符和 Path 参数名称是否一致。";
          inputParamErrors[index].row = "Path 参数还没有和接口路径对齐。";
        }
      });
    }

    examples.forEach((example, index) => {
      if (!example.query.trim()) {
        exampleErrors[index].query = "请填写用户提问。";
        exampleErrors[index].row = "调用示例需要同时填写用户提问、对应参数和示例值。";
      }
      if (!example.input_param.trim()) {
        exampleErrors[index].input_param = "请选择一个输入参数。";
        exampleErrors[index].row = "调用示例需要同时填写用户提问、对应参数和示例值。";
      } else if (!normalizedInputNames.includes(example.input_param.trim())) {
        exampleErrors[index].input_param = "当前示例关联的参数不存在，请重新选择。";
        exampleErrors[index].row = "调用示例引用了不存在的输入参数。";
      }
      if (!example.value.trim()) {
        exampleErrors[index].value = "请填写示例值。";
        exampleErrors[index].row = "调用示例需要同时填写用户提问、对应参数和示例值。";
      }
    });

    if (authType === "bearer" && !bearerTokenEnv.trim()) {
      fieldErrors.bearerTokenEnv = "请填写 Bearer Token 对应的环境变量名。";
    }
    if (authType === "api_key") {
      if (!apiKeyEnv.trim()) fieldErrors.apiKeyEnv = "请填写 API Key 对应的环境变量名。";
      if (!apiKeyName.trim()) fieldErrors.apiKeyName = "请填写 API Key 的传递字段名称。";
    }
    if (authType === "basic") {
      if (!basicUsernameEnv.trim()) fieldErrors.basicUsernameEnv = "请填写用户名环境变量名。";
      if (!basicPasswordEnv.trim()) fieldErrors.basicPasswordEnv = "请填写密码环境变量名。";
    }
    if (isDataSource && !dataType) {
      fieldErrors.dataType = "作为数据源输出时，请选择结果类型。";
    }

    if (Object.keys(fieldErrors).length) summary.push("基础信息或高级配置里还有内容需要完善。");
    if (inputParamErrors.some((item) => Object.keys(item).length > 0)) summary.push("输入参数里还有未完成或冲突的配置。");
    if (outputValidation.hasError) summary.push("返回结果里还有未完成的字段说明。");
    if (exampleErrors.some((item) => Object.keys(item).length > 0)) summary.push("调用示例里还有未完成的内容。");

    return {
      fieldErrors,
      inputParamErrors,
      outputParamErrors: outputValidation.errors,
      exampleErrors,
      hasError:
        summary.length > 0,
      summaryMessage: summary.length
        ? summary.join(" ")
        : null,
      trimmedOutputParams,
    };
  }, [
    authType,
    basicPasswordEnv,
    basicUsernameEnv,
    bearerTokenEnv,
    dataType,
    description,
    endpointPath,
    examples,
    hasPathMismatch,
    inputParams,
    isDataSource,
    method,
    name,
    normalizedInputNames,
    outputParams,
    serviceBase,
    timeoutSeconds,
    apiKeyEnv,
    apiKeyName,
  ]);
  const fieldErrors: FormFieldErrors = hasValidated ? validationState.fieldErrors : {};
  const inputParamErrors: InputParamError[] = hasValidated ? validationState.inputParamErrors : inputParams.map(() => ({}));
  const outputParamErrors = hasValidated ? validationState.outputParamErrors : createEmptyOutputErrors(outputParams);
  const exampleErrors: ExampleError[] = hasValidated ? validationState.exampleErrors : examples.map(() => ({}));

  useEffect(() => {
    const elements = FORM_SECTIONS.map((section) => document.getElementById(section.id)).filter(
      (element): element is HTMLElement => element instanceof HTMLElement
    );
    if (!elements.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visibleEntries = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visibleEntries[0]) {
          setActiveSection(visibleEntries[0].target.id as FormSectionId);
        }
      },
      {
        rootMargin: "-20% 0px -60% 0px",
        threshold: [0.1, 0.3, 0.6],
      }
    );

    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setExamples((prev) =>
      prev.map((item) =>
        inputParamNames.includes(item.input_param)
          ? item
          : {
              ...item,
              input_param: inputParamNames[0] ?? "",
            }
      )
    );
  }, [inputParamNames]);

  function getSectionSummary(sectionId: FormSectionId): string {
    if (sectionId === "tool-info") {
      return name.trim() && description.trim() && serviceBase.trim() && endpointPath.trim() ? "已完成" : "待完善";
    }
    if (sectionId === "input-params") {
      return inputParams.length ? `${inputParams.length} 个参数` : "未配置";
    }
    if (sectionId === "output-params") {
      return outputParams.length ? `${outputParams.length} 个字段` : "未配置";
    }
    if (examples.length) return `${examples.length} 条示例`;
    return "可选";
  }

  function scrollToSection(sectionId: FormSectionId) {
    setActiveSection(sectionId);
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function updateInputParam(index: number, updater: (param: APIToolInputParam) => APIToolInputParam) {
    setInputParams((prev) => prev.map((item, currentIndex) => (currentIndex === index ? updater(item) : item)));
  }

  function removeInputParam(index: number) {
    setInputParams((prev) => prev.filter((_, currentIndex) => currentIndex !== index));
  }

  function updateExample(index: number, updater: (example: APIToolExample) => APIToolExample) {
    setExamples((prev) => prev.map((item, currentIndex) => (currentIndex === index ? updater(item) : item)));
  }

  function buildPayload(url: string): APIToolCreate {
    const authConfig = buildAuthConfig({
      authType,
      bearerTokenEnv,
      apiKeyEnv,
      apiKeyPlacement,
      apiKeyName,
      basicUsernameEnv,
      basicPasswordEnv,
    });

    return {
      name: name.trim(),
      description: description.trim(),
      method,
      url,
      request_content_type: requestContentType,
      input_params: inputParams.map((item) => ({
        ...item,
        name: item.name.trim(),
        description: item.description?.trim() ? item.description.trim() : undefined,
      })),
      output_params: validationState.trimmedOutputParams,
      examples: examples.map((item) => ({
        query: item.query.trim(),
        input_param: item.input_param.trim(),
        value: item.value.trim(),
      })),
      auth_type: authType,
      auth_config: authConfig ?? null,
      timeout_seconds: parseInt(timeoutSeconds, 10),
      is_data_source: isDataSource,
      data_type: isDataSource ? dataType : null,
      is_active: isActive,
    };
  }

  function ensureReadyForAction(): APIToolCreate | null {
    setHasValidated(true);
    if (validationState.hasError) {
      setFormError(validationState.summaryMessage ?? "请先完善标记为红色的内容，再继续保存或测试。");
      return null;
    }

    try {
      const url = composeUrl(serviceBase, endpointPath);
      const payload = buildPayload(url);
      setFormError(null);
      return payload;
    } catch (error: unknown) {
      setFormError(error instanceof Error ? error.message : "表单校验失败");
      return null;
    }
  }

  function handleOpenDraftTest() {
    const payload = ensureReadyForAction();
    if (!payload) return;
    setDraftTool(payload);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const payload = ensureReadyForAction();
    if (!payload) return;

    try {
      await onSubmit(payload);
    } catch (error: unknown) {
      setFormError(error instanceof Error ? error.message : "表单校验失败");
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-7xl flex-col gap-6">
      {formError ? (
        <Alert variant="destructive">
          <AlertTitle>还有内容需要完善</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.72fr)] xl:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          <Card id="tool-info">
            <CardHeader>
              <CardTitle>工具信息</CardTitle>
              <CardDescription>先告诉系统这个工具能做什么、要请求哪个接口，以及用什么方式提交参数。</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <Field data-invalid={!!fieldErrors.name}>
                  <FieldLabel htmlFor="name">工具名称 *</FieldLabel>
                  <Input
                    id="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    aria-invalid={!!fieldErrors.name}
                    required
                    maxLength={50}
                    placeholder="例如：景点搜索"
                  />
                  <FieldDescription>给助手看的名字，尽量简短准确。{name.length}/50</FieldDescription>
                  <FieldError>{fieldErrors.name}</FieldError>
                </Field>

                <Field data-invalid={!!fieldErrors.description}>
                  <FieldLabel htmlFor="description">工具说明 *</FieldLabel>
                  <Textarea
                    id="description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    aria-invalid={!!fieldErrors.description}
                    rows={4}
                    required
                    maxLength={200}
                    placeholder="例如：按城市名称查询热门景点和简介"
                  />
                  <FieldDescription>告诉助手什么时候该调用这个工具，以及它大致会返回什么。{description.length}/200</FieldDescription>
                  <FieldError>{fieldErrors.description}</FieldError>
                </Field>

                <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                  <Field data-invalid={!!fieldErrors.serviceBase}>
                    <FieldLabel htmlFor="service-base">服务地址 *</FieldLabel>
                    <Input
                      id="service-base"
                      value={serviceBase}
                      onChange={(event) => setServiceBase(event.target.value)}
                      aria-invalid={!!fieldErrors.serviceBase}
                      placeholder="例如：https://api.example.com"
                      required
                    />
                    <FieldDescription>只填写域名和服务前缀，不要把具体参数写进这里。</FieldDescription>
                    <FieldError>{fieldErrors.serviceBase}</FieldError>
                  </Field>
                  <Field data-invalid={!!fieldErrors.endpointPath}>
                    <FieldLabel htmlFor="endpoint-path">接口路径 *</FieldLabel>
                    <Input
                      id="endpoint-path"
                      value={endpointPath}
                      onChange={(event) => setEndpointPath(event.target.value)}
                      aria-invalid={!!fieldErrors.endpointPath}
                      placeholder="例如：/attractions/{city}"
                      required
                    />
                    <FieldDescription>Path 参数请使用 {"{param}"} 占位符，例如 {"{city}"}。</FieldDescription>
                    <FieldError>{fieldErrors.endpointPath}</FieldError>
                  </Field>
                </div>

                <div className="grid gap-4 md:grid-cols-[180px_220px_minmax(0,1fr)]">
                  <Field>
                    <FieldLabel>请求方式</FieldLabel>
                    <Select value={method} onValueChange={(value) => setMethod((value as APIToolMethod | null) ?? "GET")}>
                      <SelectTrigger className="w-full">
                        <SelectTriggerLabel label={getOptionLabel(HTTP_METHOD_OPTIONS, method)} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {HTTP_METHOD_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel>提交格式</FieldLabel>
                    <Select value={requestContentType} onValueChange={(value) => setRequestContentType((value as APIToolRequestContentType | null) ?? "application/json")}>
                      <SelectTrigger className="w-full">
                        <SelectTriggerLabel label={getOptionLabel(REQUEST_CONTENT_TYPE_OPTIONS, requestContentType)} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {REQUEST_CONTENT_TYPE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="preview-url">请求地址预览</FieldLabel>
                    <Input id="preview-url" value={fullUrl} readOnly placeholder="完整地址会自动拼接在这里" />
                  </Field>
                </div>
              </FieldGroup>
            </CardContent>
          </Card>

          <Card id="input-params">
            <CardHeader>
              <CardTitle>输入参数</CardTitle>
              <CardDescription>定义调用接口时需要收集哪些信息，以及这些信息该放到哪里。</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4">
                {hasBodyParamConflict ? (
                  <Alert variant="destructive">
                    <AlertTitle>请求方式和参数位置不匹配</AlertTitle>
                    <AlertDescription>当前是 {method} 请求，不能使用 Body 参数。请改成 Query、Path 或 Header。</AlertDescription>
                  </Alert>
                ) : null}

                {hasPathMismatch ? (
                  <Alert>
                    <AlertTitle>Path 参数还没对齐</AlertTitle>
                    <AlertDescription>接口路径里的占位符需要和 Path 参数完全一致，系统才知道如何拼接最终 URL。</AlertDescription>
                  </Alert>
                ) : null}

                {inputParams.length ? (
                  <div className="flex flex-col gap-3">
                    {inputParams.map((param, index) => (
                      <div key={index} className="flex flex-col gap-4 rounded-lg border border-border/60 bg-muted/10 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline">参数 {index + 1}</Badge>
                            <Badge variant="secondary">{getOptionLabel(INPUT_TYPE_OPTIONS, param.type)}</Badge>
                            <Badge variant="outline">{getOptionLabel(INPUT_LOCATION_OPTIONS, param.location)}</Badge>
                            <Badge variant={param.required ? "default" : "outline"}>
                              {param.required ? "必填" : "可选"}
                            </Badge>
                          </div>
                          <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeInputParam(index)}>
                            <Trash2 />
                            <span className="sr-only">删除输入参数</span>
                          </Button>
                        </div>

                        <FieldError>{inputParamErrors[index]?.row}</FieldError>

                        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.25fr)]">
                          <Field data-invalid={!!inputParamErrors[index]?.name}>
                            <FieldLabel>参数名称</FieldLabel>
                            <Input
                              value={param.name}
                              onChange={(event) => updateInputParam(index, (current) => ({ ...current, name: event.target.value }))}
                              aria-invalid={!!inputParamErrors[index]?.name}
                              placeholder="例如：city"
                            />
                            <FieldError>{inputParamErrors[index]?.name}</FieldError>
                          </Field>

                          <Field>
                            <FieldLabel>参数说明</FieldLabel>
                            <Input
                              value={param.description ?? ""}
                              onChange={(event) => updateInputParam(index, (current) => ({ ...current, description: event.target.value }))}
                              placeholder="例如：要查询的城市名称"
                            />
                          </Field>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,200px)_minmax(0,200px)_minmax(0,180px)_minmax(0,220px)]">
                          <Field>
                            <FieldLabel>类型</FieldLabel>
                            <Select
                              value={param.type}
                              onValueChange={(value) =>
                                updateInputParam(index, (current) => ({ ...current, type: (value as APIToolValueType | null) ?? "string" }))
                              }
                            >
                              <SelectTrigger className="w-full">
                                <SelectTriggerLabel label={getOptionLabel(INPUT_TYPE_OPTIONS, param.type)} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  {INPUT_TYPE_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </Field>

                          <Field data-invalid={!!inputParamErrors[index]?.location}>
                            <FieldLabel>传入位置</FieldLabel>
                            <Select
                              value={param.location}
                              onValueChange={(value) =>
                                updateInputParam(index, (current) => ({
                                  ...current,
                                  location: (value as APIToolInputParam["location"] | null) ?? "query",
                                }))
                              }
                            >
                              <SelectTrigger className="w-full" aria-invalid={!!inputParamErrors[index]?.location}>
                                <SelectTriggerLabel label={getOptionLabel(INPUT_LOCATION_OPTIONS, param.location)} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  {INPUT_LOCATION_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                            <FieldError>{inputParamErrors[index]?.location}</FieldError>
                          </Field>

                          <Field>
                            <FieldLabel>是否必填</FieldLabel>
                            <Select
                              value={param.required ? "required" : "optional"}
                              onValueChange={(value) =>
                                updateInputParam(index, (current) => ({ ...current, required: value === "required" }))
                              }
                            >
                                <SelectTrigger className="w-full">
                                  <SelectTriggerLabel
                                    label={getOptionLabel(REQUIRED_OPTIONS, param.required ? "required" : "optional")}
                                  />
                                </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  <SelectItem value="required">必填</SelectItem>
                                  <SelectItem value="optional">可选</SelectItem>
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </Field>

                          <Field>
                            <FieldLabel>填写方式</FieldLabel>
                            <Select
                              value={param.fill_mode}
                              onValueChange={(value) =>
                                updateInputParam(index, (current) => ({ ...current, fill_mode: (value as APIToolFillMode | null) ?? "llm" }))
                              }
                            >
                              <SelectTrigger className="w-full">
                                <SelectTriggerLabel label={getOptionLabel(FILL_MODE_OPTIONS, param.fill_mode)} />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  {FILL_MODE_OPTIONS.map((option) => (
                                    <SelectItem key={option.value} value={option.value}>
                                      {option.label}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </Field>
                        </div>

                        <div className="rounded-lg border border-dashed border-border/60 bg-background/70 px-3 py-2 text-sm text-muted-foreground">
                          {param.location === "path"
                            ? "Path 参数会自动替换接口路径中的占位符，例如 /cities/{city}。"
                            : param.location === "query"
                              ? "Query 参数会自动追加到 URL 查询串，适合筛选条件和分页参数。"
                              : param.location === "body"
                                ? "Body 参数会自动组装成 JSON 请求体，适合 POST / PUT 请求。"
                                : "Header 参数会作为请求头透传，适合 trace_id、租户标识等场景。"}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <Empty className="border border-dashed border-border/70 bg-muted/20 py-10">
                    <EmptyHeader>
                      <EmptyTitle>还没有输入参数</EmptyTitle>
                      <EmptyDescription>如果这个接口需要城市、股票代码或筛选条件，就从这里开始添加。</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}

                <div className="flex justify-start">
                  <Button type="button" variant="outline" onClick={() => setInputParams((prev) => [...prev, createInputParam()])}>
                    <Plus data-icon="inline-start" />
                    添加输入参数
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card id="output-params">
            <CardHeader>
              <CardTitle>返回结果</CardTitle>
              <CardDescription>补充接口会返回哪些关键字段，方便测试、排查问题和帮助助手理解结果结构。</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-col gap-4">
                {outputParams.length ? (
                  <OutputParamEditor params={outputParams} errors={outputParamErrors} onChange={setOutputParams} />
                ) : (
                  <Empty className="border border-dashed border-border/70 bg-muted/20 py-10">
                    <EmptyHeader>
                      <EmptyTitle>还没有返回字段</EmptyTitle>
                      <EmptyDescription>建议至少描述 1 到 3 个关键返回字段，后续调试会轻松很多。</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                )}

                <div className="flex justify-start">
                  <Button type="button" variant="outline" onClick={() => setOutputParams((prev) => [...prev, createOutputParam()])}>
                    <Plus data-icon="inline-start" />
                    添加返回字段
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card id="advanced-settings">
            <CardHeader>
              <CardTitle>高级配置</CardTitle>
              <CardDescription>这些设置不是每个接口都需要，只有你希望助手理解得更准或接口有额外要求时再补充。</CardDescription>
            </CardHeader>
            <CardContent>
              <FieldGroup>
                <FieldSet>
                  <FieldLegend>调用示例</FieldLegend>
                  <FieldDescription>可以补几条典型示例，帮助助手更好地理解用户问题和参数之间的关系。</FieldDescription>

                  {examples.length ? (
                    <div className="flex flex-col gap-3">
                      {examples.map((example, index) => (
                        <div key={index} className="flex flex-col gap-3 rounded-lg border border-border/60 bg-muted/10 p-4">
                          <FieldError>{exampleErrors[index]?.row}</FieldError>
                          <div className="grid gap-3 xl:grid-cols-[minmax(0,1.2fr)_220px_minmax(0,1fr)_auto] xl:items-start">
                            <Field data-invalid={!!exampleErrors[index]?.query}>
                              <FieldLabel>用户提问</FieldLabel>
                              <Input
                                value={example.query}
                                onChange={(event) => updateExample(index, (current) => ({ ...current, query: event.target.value }))}
                                aria-invalid={!!exampleErrors[index]?.query}
                                placeholder="例如：帮我查一下杭州的热门景点"
                              />
                              <FieldError>{exampleErrors[index]?.query}</FieldError>
                            </Field>
                            <Field data-invalid={!!exampleErrors[index]?.input_param}>
                              <FieldLabel>对应参数</FieldLabel>
                              <Select
                                value={inputParamNames.includes(example.input_param) ? example.input_param : "__none__"}
                                onValueChange={(value) =>
                                  updateExample(index, (current) => ({
                                    ...current,
                                    input_param: !value || value === "__none__" ? "" : value,
                                  }))
                                }
                              >
                                <SelectTrigger className="w-full" aria-invalid={!!exampleErrors[index]?.input_param}>
                                  <SelectTriggerLabel
                                    label={inputParamNames.includes(example.input_param) ? example.input_param : "暂不关联"}
                                    placeholder="请选择一个输入参数"
                                  />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    <SelectItem value="__none__">暂不关联</SelectItem>
                                    {inputParamNames.length ? (
                                      inputParamNames.map((paramName, paramIndex) => (
                                        <SelectItem key={`${paramName}-${paramIndex}`} value={paramName}>
                                          {paramName}
                                        </SelectItem>
                                      ))
                                    ) : null}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                              <FieldError>{exampleErrors[index]?.input_param}</FieldError>
                            </Field>
                            <Field data-invalid={!!exampleErrors[index]?.value}>
                              <FieldLabel>示例值</FieldLabel>
                              <Input
                                value={example.value}
                                onChange={(event) => updateExample(index, (current) => ({ ...current, value: event.target.value }))}
                                aria-invalid={!!exampleErrors[index]?.value}
                                placeholder="例如：杭州"
                              />
                              <FieldError>{exampleErrors[index]?.value}</FieldError>
                            </Field>
                            <div className="flex items-end justify-end">
                              <Button type="button" variant="ghost" size="icon-sm" onClick={() => setExamples((prev) => prev.filter((_, currentIndex) => currentIndex !== index))}>
                                <Trash2 />
                                <span className="sr-only">删除示例</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Empty className="border border-dashed border-border/70 bg-muted/20 py-8">
                      <EmptyHeader>
                        <EmptyTitle>还没有调用示例</EmptyTitle>
                        <EmptyDescription>如果你希望助手更容易理解这个工具，补一两条真实提问会很有帮助。</EmptyDescription>
                      </EmptyHeader>
                    </Empty>
                  )}

                  <div className="flex justify-start">
                    <Button type="button" variant="outline" onClick={() => setExamples((prev) => [...prev, createExample(inputParamNames[0] ?? "")])}>
                      <Plus data-icon="inline-start" />
                      新增示例
                    </Button>
                  </div>
                </FieldSet>

                <Separator />

                <FieldSet>
                  <FieldLegend>认证设置</FieldLegend>
                  <FieldDescription>这里只保存环境变量名和非敏感配置，真正的密钥仍由运行环境提供。</FieldDescription>

                  <Field>
                    <FieldLabel>认证方式</FieldLabel>
                    <Select value={authType} onValueChange={(value) => setAuthType((value as APIToolAuthType | null) ?? "none")}>
                      <SelectTrigger className="w-full md:w-60">
                        <SelectTriggerLabel label={getOptionLabel(AUTH_TYPE_OPTIONS, authType)} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {AUTH_TYPE_OPTIONS.map((option) => (
                            <SelectItem key={option.value} value={option.value}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>

                  {authType === "bearer" ? (
                    <Field data-invalid={!!fieldErrors.bearerTokenEnv}>
                      <FieldLabel htmlFor="bearer-token-env">Token 环境变量名</FieldLabel>
                      <Input
                        id="bearer-token-env"
                        value={bearerTokenEnv}
                        onChange={(event) => setBearerTokenEnv(event.target.value)}
                        aria-invalid={!!fieldErrors.bearerTokenEnv}
                        placeholder="例如：ATTRACTIONS_API_TOKEN"
                      />
                      <FieldError>{fieldErrors.bearerTokenEnv}</FieldError>
                    </Field>
                  ) : null}

                  {authType === "api_key" ? (
                    <div className="grid gap-4 md:grid-cols-[180px_minmax(0,1fr)_minmax(0,1fr)]">
                      <Field>
                        <FieldLabel>传递位置</FieldLabel>
                        <Select value={apiKeyPlacement} onValueChange={(value) => setApiKeyPlacement((value as ApiKeyPlacement | null) ?? "header")}>
                          <SelectTrigger className="w-full">
                            <SelectTriggerLabel label={getOptionLabel(API_KEY_PLACEMENT_OPTIONS, apiKeyPlacement)} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              <SelectItem value="header">Header</SelectItem>
                              <SelectItem value="query">Query</SelectItem>
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                      <Field data-invalid={!!fieldErrors.apiKeyName}>
                        <FieldLabel htmlFor="api-key-name">{apiKeyPlacement === "header" ? "请求头名称" : "查询参数名称"}</FieldLabel>
                        <Input
                          id="api-key-name"
                          value={apiKeyName}
                          onChange={(event) => setApiKeyName(event.target.value)}
                          aria-invalid={!!fieldErrors.apiKeyName}
                          placeholder={apiKeyPlacement === "header" ? "例如：X-API-Key" : "例如：api_key"}
                        />
                        <FieldError>{fieldErrors.apiKeyName}</FieldError>
                      </Field>
                      <Field data-invalid={!!fieldErrors.apiKeyEnv}>
                        <FieldLabel htmlFor="api-key-env">API Key 环境变量名</FieldLabel>
                        <Input
                          id="api-key-env"
                          value={apiKeyEnv}
                          onChange={(event) => setApiKeyEnv(event.target.value)}
                          aria-invalid={!!fieldErrors.apiKeyEnv}
                          placeholder="例如：ATTRACTIONS_API_KEY"
                        />
                        <FieldError>{fieldErrors.apiKeyEnv}</FieldError>
                      </Field>
                    </div>
                  ) : null}

                  {authType === "basic" ? (
                    <div className="grid gap-4 md:grid-cols-2">
                      <Field data-invalid={!!fieldErrors.basicUsernameEnv}>
                        <FieldLabel htmlFor="basic-username-env">用户名环境变量名</FieldLabel>
                        <Input
                          id="basic-username-env"
                          value={basicUsernameEnv}
                          onChange={(event) => setBasicUsernameEnv(event.target.value)}
                          aria-invalid={!!fieldErrors.basicUsernameEnv}
                          placeholder="例如：ATTRACTIONS_API_USER"
                        />
                        <FieldError>{fieldErrors.basicUsernameEnv}</FieldError>
                      </Field>
                      <Field data-invalid={!!fieldErrors.basicPasswordEnv}>
                        <FieldLabel htmlFor="basic-password-env">密码环境变量名</FieldLabel>
                        <Input
                          id="basic-password-env"
                          value={basicPasswordEnv}
                          onChange={(event) => setBasicPasswordEnv(event.target.value)}
                          aria-invalid={!!fieldErrors.basicPasswordEnv}
                          placeholder="例如：ATTRACTIONS_API_PASSWORD"
                        />
                        <FieldError>{fieldErrors.basicPasswordEnv}</FieldError>
                      </Field>
                    </div>
                  ) : null}
                </FieldSet>

                <Separator />

                <FieldSet>
                  <FieldLegend>结果用途</FieldLegend>
                  <FieldDescription>如果这个工具返回的是结构化数据，可以把它标记成数据源，方便后续工作流引用。</FieldDescription>

                  <Field orientation="horizontal">
                    <Checkbox id="is-data-source" checked={isDataSource} onCheckedChange={(checked) => setIsDataSource(checked === true)} />
                    <FieldContent>
                      <FieldLabel htmlFor="is-data-source">作为数据源输出</FieldLabel>
                      <FieldDescription>开启后，结果会按数据附件方式挂到运行记录里。</FieldDescription>
                    </FieldContent>
                  </Field>

                  {isDataSource ? (
                    <Field data-invalid={!!fieldErrors.dataType}>
                      <FieldLabel>结果类型</FieldLabel>
                      <Select value={dataType} onValueChange={(value) => setDataType((value as APIToolDataType | null) ?? "json")}>
                        <SelectTrigger className="w-full md:w-60" aria-invalid={!!fieldErrors.dataType}>
                          <SelectTriggerLabel label={getOptionLabel(DATA_TYPE_OPTIONS, dataType)} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {DATA_TYPE_OPTIONS.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FieldError>{fieldErrors.dataType}</FieldError>
                    </Field>
                  ) : null}
                </FieldSet>

                <Separator />

                <FieldSet>
                  <FieldLegend>其他设置</FieldLegend>

                  <div className="grid gap-4 md:grid-cols-[200px_minmax(0,1fr)]">
                    <Field data-invalid={!!fieldErrors.timeoutSeconds}>
                      <FieldLabel htmlFor="timeout-seconds">超时时间（秒）</FieldLabel>
                      <Input
                        id="timeout-seconds"
                        value={timeoutSeconds}
                        onChange={(event) => setTimeoutSeconds(event.target.value)}
                        type="number"
                        min={1}
                        max={120}
                        aria-invalid={!!fieldErrors.timeoutSeconds}
                      />
                      <FieldError>{fieldErrors.timeoutSeconds}</FieldError>
                    </Field>

                    <Field orientation="horizontal">
                      <Checkbox id="is-active" checked={isActive} onCheckedChange={(checked) => setIsActive(checked === true)} />
                      <FieldContent>
                        <FieldLabel htmlFor="is-active">创建后立即启用</FieldLabel>
                        <FieldDescription>关闭后这个工具会暂时隐藏，不会出现在助手的可用能力列表里。</FieldDescription>
                      </FieldContent>
                    </Field>
                  </div>
                </FieldSet>
              </FieldGroup>
            </CardContent>
          </Card>
        </div>

        <Card className="xl:sticky xl:top-8">
          <CardHeader>
            <CardTitle>创建导航</CardTitle>
            <CardDescription>按顺序完成 4 个步骤，右侧会显示当前正在编辑的区域。</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-5">
              <ScrollArea className="max-h-[56vh]">
                <div className="flex flex-col gap-2">
                  {FORM_SECTIONS.map((section) => (
                    <Button
                      key={section.id}
                      type="button"
                      variant={activeSection === section.id ? "secondary" : "ghost"}
                      className="h-auto justify-between px-3 py-2"
                      onClick={() => scrollToSection(section.id)}
                    >
                      <div className="flex items-center gap-2">
                        <ChevronRight className={cn(activeSection === section.id && "text-primary")} />
                        <span>{section.label}</span>
                      </div>
                      <Badge variant={activeSection === section.id ? "default" : "outline"}>{getSectionSummary(section.id)}</Badge>
                    </Button>
                  ))}
                </div>
              </ScrollArea>

              <div className="rounded-lg border border-border/70 bg-muted/20 p-4">
                <div className="flex flex-col gap-1">
                  <div className="text-sm font-medium">接口验证</div>
                  <p className="text-sm text-muted-foreground">不必先保存，先用当前配置试一次请求，确认参数位置、认证和返回结果都正确。</p>
                </div>
                <Button type="button" variant="outline" className="mt-4 w-full" onClick={handleOpenDraftTest}>
                  保存前测试
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => window.history.back()}>
          取消
        </Button>
        <Button type="button" variant="outline" onClick={handleOpenDraftTest}>
          保存前测试
        </Button>
        <Button type="submit" disabled={loading}>
          {submitLabel}
        </Button>
      </div>

      <APIToolTestDialog tool={null} draftTool={draftTool} onClose={() => setDraftTool(null)} />
    </form>
  );
}
