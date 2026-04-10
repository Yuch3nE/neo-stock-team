import { fetchEventSource } from "@microsoft/fetch-event-source";
import { useAuthStore } from "@/stores/auth-store";
import { refreshAccessToken } from "@/lib/api-client";
import type { GuidanceCopilotRequest, GuidanceCopilotStreamEvent, SSEEvent } from "@/types/api";

// SSE 直连后端，绕过 Next.js 代理（rewrites 会缓冲 SSE 流）
const SSE_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:53001";
const GUIDANCE_COPILOT_STREAM_PATH = "/api/agents/guidance-copilot/stream";

export type SSEEventCallback = (event: SSEEvent) => void;
export type SSECloseCallback = () => void;
export type SSEErrorCallback = (err: unknown) => void;
export type GuidanceCopilotEventCallback = (event: GuidanceCopilotStreamEvent) => void;

interface SSEOptions {
  lastSeq?: number;
  getLastSeq?: () => number;
  onEvent: SSEEventCallback;
  onClose?: SSECloseCallback;
  onError?: SSEErrorCallback;
  signal?: AbortSignal;
}

interface GuidanceCopilotStreamOptions {
  onEvent: GuidanceCopilotEventCallback;
  onClose?: SSECloseCallback;
  onError?: SSEErrorCallback;
  signal?: AbortSignal;
}

async function fetchWithAuthRefresh(input: string, init: RequestInit = {}): Promise<Response> {
  const buildHeaders = (token: string | null, extraHeaders?: HeadersInit) => {
    const headers = new Headers(extraHeaders);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    } else {
      headers.delete("Authorization");
    }
    return headers;
  };

  const token = useAuthStore.getState().accessToken;
  let response = await window.fetch(input, {
    ...init,
    headers: buildHeaders(token, init.headers),
    credentials: "omit",
  });

  if (response.status !== 401) {
    return response;
  }

  const newToken = await refreshAccessToken();
  if (!newToken) {
    useAuthStore.getState().logout();
    return response;
  }

  useAuthStore.getState().setAccessToken(newToken);
  response = await window.fetch(input, {
    ...init,
    headers: buildHeaders(newToken, init.headers),
    credentials: "omit",
  });

  return response;
}

/**
 * 订阅 Workflow 运行 SSE 事件流
 * - 自动注入 Authorization: Bearer
 * - 支持 lastSeq 断线重连
 */
export function connectSSE(workflowRunId: string, options: SSEOptions): AbortController {
  const controller = options.signal
    ? (() => {
        // 如果外部传入 signal，则创建一个新的 controller 并与外部 signal 联动
        const c = new AbortController();
        options.signal!.addEventListener("abort", () => c.abort());
        return c;
      })()
    : new AbortController();

  const buildUrl = () => {
    const lastSeq = Math.max(options.getLastSeq?.() ?? options.lastSeq ?? 0, 0);
    return `${SSE_BASE_URL}/api/workflows/runs/${workflowRunId}/stream?last_seq=${lastSeq}`;
  };

  const headers: Record<string, string> = {};

  fetchEventSource(buildUrl(), {
    method: "GET",
    headers,
    // SSE 直连后端时不发送 cookie，使用 Bearer token 认证
    signal: controller.signal,
    // 保持后台连接，避免 visibilitychange 触发的无意义重连。
    openWhenHidden: true,
    fetch: (_input, init) => fetchWithAuthRefresh(buildUrl(), init),
    onmessage(msg) {
      if (!msg.event || !msg.data) return;
      const seq = msg.id ? parseInt(msg.id, 10) : 0;
      try {
        const data = JSON.parse(msg.data);
        options.onEvent({
          seq,
          event_type: msg.event,
          data,
        });
      } catch (e) {
        // 解析失败时记录日志，方便排查
        console.warn("[SSE] 事件解析失败:", msg.event, msg.data, e);
      }
    },
    onclose() {
      options.onClose?.();
    },
    onerror(err) {
      // 用户主动取消时不触发 onError 回调
      if (controller.signal.aborted || options.signal?.aborted) {
        throw err;
      }
      options.onError?.(err);
      // 抛出异常阻止 fetchEventSource 自动重连（由调用方决定是否重连）
      throw err;
    },
  }).catch(() => {
    // 吸收 fetchEventSource 因 onerror 抛出导致的 Promise rejection，
    // 防止变成 unhandled rejection。错误已在 onerror 中通过 options.onError 通知调用方。
  });

  return controller;
}

/**
 * Guidance Copilot 流式对话
 * - 通过 POST SSE 直连后端
 * - 一次请求对应一次完整的 Copilot 回复
 */
export async function streamGuidanceCopilot(body: GuidanceCopilotRequest, options: GuidanceCopilotStreamOptions): Promise<void> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  await fetchEventSource(`${SSE_BASE_URL}${GUIDANCE_COPILOT_STREAM_PATH}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: options.signal,
    openWhenHidden: true,
    fetch: (input, init) => fetchWithAuthRefresh(typeof input === "string" ? input : String(input), init),
    async onopen(response) {
      if (response.ok) {
        return;
      }
      let detail = `Guidance Copilot 请求失败（${response.status}）`;
      try {
        const payload = (await response.json()) as { detail?: string };
        if (typeof payload.detail === "string" && payload.detail) {
          detail = payload.detail;
        }
      } catch {
        // 保持默认错误文案
      }
      throw new Error(detail);
    },
    onmessage(msg) {
      if (!msg.event || !msg.data) return;
      const data = JSON.parse(msg.data) as Record<string, unknown>;
      if (msg.event === "error") {
        throw new Error(typeof data.detail === "string" ? data.detail : "Guidance Copilot 调用失败");
      }
      options.onEvent({
        event_type: msg.event as GuidanceCopilotStreamEvent["event_type"],
        data,
      });
    },
    onclose() {
      options.onClose?.();
    },
    onerror(err) {
      options.onError?.(err);
      throw err;
    },
  });
}
