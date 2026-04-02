"use client";

import { useEffect, useRef } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useRunStore } from "@/stores/run-store";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import { MarkdownRenderer } from "@/components/reports/markdown-renderer";
import { Loader2 } from "lucide-react";

interface StreamingPanelProps {
  departmentId: string;
  stepId?: string;
  title?: string;
}

export function StreamingPanel({ departmentId, stepId, title }: StreamingPanelProps) {
  const delta = useRunStore((s) => s.streamingDeltas[departmentId] ?? "");
  const isStreaming = useRunStore((s) => s.streamingActive[departmentId] ?? false);
  const stepStatus = useRunStore((s) => (stepId ? s.stepStatuses[stepId] : null));
  const bottomRef = useRef<HTMLDivElement>(null);

  // 自动滚动到底部
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [delta]);

  return (
    <div className="flex h-full flex-col rounded-lg border">
      <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{title ?? departmentId}</span>
          {isStreaming && <Loader2 className="h-3 w-3 animate-spin text-blue-500" />}
        </div>
        <Badge variant={stepStatus ? runStatusVariant(stepStatus) : "outline"} className="text-[10px]">
          {stepStatus ? runStatusLabel(stepStatus) : "等待中"}
        </Badge>
      </div>
      <ScrollArea className="flex-1 p-3">
        {delta ? (
          <div>
            <MarkdownRenderer content={delta} className="text-xs" />
            <div ref={bottomRef} />
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">等待输出…</p>
        )}
      </ScrollArea>
    </div>
  );
}
