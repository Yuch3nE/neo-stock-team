"use client";

import { useEffect, useRef } from "react";
import { connectSSE } from "@/lib/sse-client";
import { useRunStore } from "@/stores/run-store";
import type { WorkflowRunResponse } from "@/types/api";

interface UseSSEOptions {
  runId: string;
  enabled?: boolean;
  onComplete?: () => void;
}

const TERMINAL_STATUSES: WorkflowRunResponse["status"][] = [
  "completed",
  "failed",
  "cancelled",
  "interrupted",
];

export function useSSE({ runId, enabled = true, onComplete }: UseSSEOptions) {
  const { appendEvent, setRunStatus } = useRunStore();
  const abortRef = useRef<AbortController | null>(null);
  const lastSeqRef = useRef(0);

  useEffect(() => {
    if (!runId || !enabled) return;

    const controller = connectSSE(runId, {
      lastSeq: lastSeqRef.current,
      onEvent(event) {
        appendEvent(event);
        // 更新 lastSeq 用于断线重连
        if (event.seq > 0) {
          lastSeqRef.current = event.seq;
        }
        // 处理运行状态变化
        const { event_type, data } = event;
        if (event_type === "workflow.completed") {
          setRunStatus("completed");
          onComplete?.();
        } else if (event_type === "workflow.failed") {
          setRunStatus("failed");
          onComplete?.();
        } else if (event_type === "workflow.cancelled") {
          setRunStatus("cancelled");
          onComplete?.();
        }
        // 检测终止状态
        const status = data?.status as WorkflowRunResponse["status"] | undefined;
        if (status && TERMINAL_STATUSES.includes(status)) {
          setRunStatus(status);
          onComplete?.();
        }
      },
      onClose() {
        // SSE 正常关闭
      },
      onError() {
        // 连接错误，可在此实现重连逻辑
      },
    });

    abortRef.current = controller;

    return () => {
      controller.abort();
    };
  }, [runId, enabled, appendEvent, setRunStatus, onComplete]);

  function disconnect() {
    abortRef.current?.abort();
  }

  return { disconnect };
}
