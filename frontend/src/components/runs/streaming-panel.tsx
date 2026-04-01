"use client";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useRunStore } from "@/stores/run-store";
import { runStatusLabel, runStatusVariant } from "@/lib/status";

interface StreamingPanelProps {
  departmentId: string;
  stepId?: string;
  title?: string;
}

export function StreamingPanel({ departmentId, stepId, title }: StreamingPanelProps) {
  const delta = useRunStore((s) => s.streamingDeltas[departmentId] ?? "");
  const stepStatus = useRunStore((s) => (stepId ? s.stepStatuses[stepId] : null));

  return (
    <div className="flex h-full flex-col rounded-lg border">
      <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2">
        <span className="truncate text-sm font-medium">{title ?? departmentId}</span>
        <Badge variant={stepStatus ? runStatusVariant(stepStatus) : "outline"} className="text-[10px]">
          {stepStatus ? runStatusLabel(stepStatus) : "等待中"}
        </Badge>
      </div>
      <ScrollArea className="flex-1 p-3">
        {delta ? (
          <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap">{delta}</pre>
        ) : (
          <p className="text-xs text-muted-foreground">等待输出…</p>
        )}
      </ScrollArea>
    </div>
  );
}
