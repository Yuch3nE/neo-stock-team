/**
 * API 客户端
 * - 自动注入 Authorization: Bearer <access_token>
 * - 401 时自动调用 /api/auth/refresh 刷新，重试一次
 * - 支持 JSON 请求/响应
 */

import { useAuthStore } from "@/stores/auth-store";

const BASE_URL = "";

class ApiError extends Error {
  constructor(
    public status: number,
    public detail: string,
    public raw?: unknown
  ) {
    super(detail);
    this.name = "ApiError";
  }
}

export { ApiError };

async function refreshAccessToken(): Promise<string | null> {
  const res = await fetch(`${BASE_URL}/api/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data.access_token ?? null;
}

export { refreshAccessToken };

async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const token = useAuthStore.getState().accessToken;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${input}`, { ...init, headers, credentials: "include" });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError(0, "网络异常，无法连接到服务器");
  }

  if (res.status === 401) {
    // 尝试刷新 token
    const newToken = await refreshAccessToken();
    if (newToken) {
      useAuthStore.getState().setAccessToken(newToken);
      headers["Authorization"] = `Bearer ${newToken}`;
      return fetch(`${BASE_URL}${input}`, { ...init, headers, credentials: "include" });
    }
    // 刷新失败，登出
    useAuthStore.getState().logout();
  }

  return res;
}

async function parseResponse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as unknown as T;
  const text = await res.text();
  if (!text) return undefined as unknown as T;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError(res.status, text);
  }
  if (!res.ok) {
    const detail = (data as { detail?: string })?.detail ?? res.statusText;
    throw new ApiError(res.status, typeof detail === "string" ? detail : JSON.stringify(detail), data);
  }
  return data as T;
}

export const apiClient = {
  async get<T>(url: string): Promise<T> {
    const res = await apiFetch(url, { method: "GET" });
    return parseResponse<T>(res);
  },

  async post<T>(url: string, body?: unknown): Promise<T> {
    const res = await apiFetch(url, {
      method: "POST",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return parseResponse<T>(res);
  },

  async put<T>(url: string, body?: unknown): Promise<T> {
    const res = await apiFetch(url, {
      method: "PUT",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return parseResponse<T>(res);
  },

  async del<T = void>(url: string): Promise<T> {
    const res = await apiFetch(url, { method: "DELETE" });
    return parseResponse<T>(res);
  },

  /** 文件上传（multipart/form-data），不设 Content-Type 让浏览器自动处理 boundary */
  async postFormData<T>(url: string, formData: FormData): Promise<T> {
    const token = useAuthStore.getState().accessToken;
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    let res = await fetch(`${BASE_URL}${url}`, { method: "POST", body: formData, headers, credentials: "include" });

    if (res.status === 401) {
      const newToken = await refreshAccessToken();
      if (newToken) {
        useAuthStore.getState().setAccessToken(newToken);
        headers["Authorization"] = `Bearer ${newToken}`;
        res = await fetch(`${BASE_URL}${url}`, { method: "POST", body: formData, headers, credentials: "include" });
      } else {
        useAuthStore.getState().logout();
      }
    }
    return parseResponse<T>(res);
  },

  /** 获取原始文本响应（供 YAML 导出下载使用） */
  async getRaw(url: string): Promise<{ text: string; filename: string }> {
    const token = useAuthStore.getState().accessToken;
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const res = await fetch(`${BASE_URL}${url}`, { method: "GET", headers, credentials: "include" });
    if (!res.ok) {
      const text = await res.text();
      throw new ApiError(res.status, text);
    }
    const disposition = res.headers.get("Content-Disposition") ?? "";
    const match = disposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
    const filename = match ? match[1].replace(/['"]/g, "") : "config.yaml";
    return { text: await res.text(), filename };
  },

  /** 获取原始 Response，供 SSE 使用 */
  getAccessToken(): string | null {
    return useAuthStore.getState().accessToken;
  },
};
