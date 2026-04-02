"use client";

import { useEffect, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { connectSSE } from "@/lib/sse-client";
import { useRunStore } from "@/stores/run-store";
import type { SSEEvent, WorkflowRunDetail, WorkflowRunResponse } from "@/types/api";

interface UseSSEOptions {
  runId: string;
  enabled?: boolean;
  onComplete?: () => void;
}

const TERMINAL_STATUSES: WorkflowRunResponse["status"][] = ["completed", "failed", "cancelled", "interrupted"];

export function useSSE({ runId, enabled = true, onComplete }: UseSSEOptions) {
  const qc = useQueryClient();
  const appendEvent = useRunStore((s) => s.appendEvent);
  const setRunStatus = useRunStore((s) => s.setRunStatus);
  const abortRef = useRef<AbortController | null>(null);
  const lastSeqRef = useRef(0);
  const previousRunIdRef = useRef<string | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const refreshRunQueries = useCallback(
    (status: WorkflowRunResponse["status"]) => {
      if (!runId) {
        return;
      }

      qc.setQueryData<WorkflowRunDetail | undefined>(
        ["runs", runId],
        (current) => (current ? { ...current, status } : current),
      );
      qc.invalidateQueries({ queryKey: ["runs"] });
      qc.invalidateQueries({ queryKey: ["runs", runId] });
      qc.invalidateQueries({ queryKey: ["runs", runId, "steps"] });
      qc.invalidateQueries({ queryKey: ["runs", runId, "docs"] });
    },
    [qc, runId],
  );

  const finishRun = useCallback(
    (status: WorkflowRunResponse["status"]) => {
      setRunStatus(status);
      refreshRunQueries(status);
      onCompleteRef.current?.();
    },
    [refreshRunQueries, setRunStatus],
  );

  useEffect(() => {
    if (previousRunIdRef.current !== runId) {
      lastSeqRef.current = 0;
      previousRunIdRef.current = runId || null;
    }
  }, [runId]);

  // 稳定的事件处理回调，不依赖外部变量
  const handleEvent = useCallback(
    (event: SSEEvent) => {
      appendEvent(event);
      if (event.seq > 0) {
        lastSeqRef.current = event.seq;
      }
      const { event_type, data } = event;
      if (event_type === "workflow.completed") {
        finishRun("completed");
        return;
      }
      if (event_type === "workflow.failed") {
        finishRun("failed");
        return;
      }
      if (event_type === "workflow.cancelled") {
        finishRun("cancelled");
        return;
      }
      const status = data?.status as WorkflowRunResponse["status"] | undefined;
      if (status && TERMINAL_STATUSES.includes(status)) {
        finishRun(status);
      }
    },
    [appendEvent, finishRun]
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
