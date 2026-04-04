import type { APIToolTestResult } from "@/types/api";

function formatJsonForDisplay(value: unknown): string {
  if (typeof value === "string") return value;
  return JSON.stringify(value, null, 2) ?? String(value);
}

export function createFailedTestResult(message: string): APIToolTestResult {
  return {
    success: false,
    status_code: null,
    latency_ms: null,
    request_url: null,
    request_headers: null,
    request_query_params: null,
    request_body: null,
    response_raw: null,
    response_extracted: null,
    error_message: message,
  };
}

export function getRequestPreviewItems(result: APIToolTestResult | null): Array<{ label: string; value: string }> {
  return [
    { label: "请求地址", value: result?.request_url ?? "—" },
    {
      label: "请求头",
      value: result?.request_headers ? formatJsonForDisplay(result.request_headers) : "—",
    },
    {
      label: "查询参数",
      value: result?.request_query_params ? formatJsonForDisplay(result.request_query_params) : "—",
    },
    {
      label: "请求体",
      value:
        result?.request_body !== undefined && result?.request_body !== null
          ? formatJsonForDisplay(result.request_body)
          : "—",
    },
  ];
}

export function getResponsePreviewItems(result: APIToolTestResult | null): Array<{ label: string; value: string }> {
  return [
    { label: "原始响应", value: result?.response_raw ?? "—" },
    {
      label: "最终结果",
      value:
        result?.response_extracted !== undefined && result?.response_extracted !== null
          ? formatJsonForDisplay(result.response_extracted)
          : "—",
    },
  ];
}
