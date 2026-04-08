"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/stores/auth-store";
import { apiClient } from "@/lib/api-client";
import type { UserResponse } from "@/types/api";

/**
 * 认证守卫：检查 accessToken，若无则尝试 refresh，仍无则跳转登录页
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { accessToken, user, setAccessToken, setUser, logout } = useAuthStore();

  useEffect(() => {
    if (accessToken) return;

    const abortController = new AbortController();

    // 无 token，尝试 refresh（利用 HttpOnly Cookie）
    (async () => {
      try {
        const res = await fetch("/api/auth/refresh", {
          method: "POST",
          credentials: "include",
          signal: abortController.signal,
        });
        if (!res.ok) throw new Error("refresh failed");
        const data = await res.json();
        setAccessToken(data.access_token);
        // 同时获取用户信息
        const me = await apiClient.get<UserResponse>("/api/auth/me");
        setUser(me);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        logout();
        router.replace("/login");
      }
    })();

    return () => abortController.abort();
  }, [accessToken, router, setAccessToken, setUser, logout]);

  // 已有 token 但没 user 信息时，加载 user
  useEffect(() => {
    if (!accessToken || user) return;
    apiClient
      .get<UserResponse>("/api/auth/me")
      .then(setUser)
      .catch(() => {
        logout();
        router.replace("/login");
      });
  }, [accessToken, user, router, setUser, logout]);

  if (!accessToken) {
    return <div className="flex h-screen items-center justify-center text-muted-foreground">加载中…</div>;
  }

  return <>{children}</>;
}
