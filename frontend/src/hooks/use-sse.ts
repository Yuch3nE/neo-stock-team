"use client";

import { useEffect, useRef, useCallback } from "react";
import { connectSSE } from "@/lib/sse-client";
import { useRunStore } from "@/stores/run-store";
import type { SSEEvent, WorkflowRunResponse } from "@/types/api";

interface UseSSEOptions {
  runId: string;
  enabled?: boolean;
  onComplete?: () => void;
}

const TERMINAL_STATUSES: WorkflowRunResponse["status"][] = ["completed", "failed", "cancelled", "interrupted"];

export function useSSE({ runId, enabled = true, onComplete }: UseSSEOptions) {
  const appendEvent = useRunStore((s) => s.appendEvent);
  const setRunStatus = useRunStore((s) => s.setRunStatus);
  const abortRef = useRef<AbortController | null>(null);
  const lastSeqRef = useRef(0);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  // 稳定的事件处理回调，不依赖外部变量
  const handleEvent = useCallback(
    (event: SSEEvent) => {
      appendEvent(event);
      if (event.seq > 0) {
        lastSeqRef.current = event.seq;
      }
      const { event_type, data } = event;
      if (event_type === "workflow.completed") {
        setRunStatus("completed");
        onCompleteRef.current?.();
      } else if (event_type === "workflow.failed") {
        setRunStatus("failed");
        onCompleteRef.current?.();
      } else if (event_type === "workflow.cancelled") {
        setRunStatus("cancelled");
        onCompleteRef.current?.();
      }
      const status = data?.status as WorkflowRunResponse["status"] | undefined;
      if (status && TERMINAL_STATUSES.includes(status)) {
        setRunStatus(status);
        onCompleteRef.current?.();
      }
    },
    [appendEvent, setRunStatus]
  );

  useEffect(() => {
    if (!runId || !enabled) return;

    const controller = connectSSE(runId, {
      lastSeq: lastSeqRef.current,
      getLastSeq: () => lastSeqRef.current,
      onEvent: handleEvent,
      onClose() {
        // SSE 正常关闭
      },
      onError() {
        // 连接错误，不自动重连
      },
    });

    abortRef.current = controller;

    return () => {
      controller.abort();
    };
  }, [runId, enabled, handleEvent]);

  function disconnect() {
    abortRef.current?.abort();
  }

  return { disconnect };
}
