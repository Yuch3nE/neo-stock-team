"use client";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useRunStore } from "@/stores/run-store";

interface StreamingPanelProps {
  departmentId: string;
  title?: string;
}

export function StreamingPanel({ departmentId, title }: StreamingPanelProps) {
  const delta = useRunStore((s) => s.streamingDeltas[departmentId] ?? "");
  const stepStatus = useRunStore((s) => Object.entries(s.stepStatuses).find(([, v]) => v)?.[1]);

  return (
    <div className="flex h-full flex-col rounded-lg border">
      <div className="flex items-center justify-between border-b bg-muted/40 px-3 py-2">
        <span className="truncate text-sm font-medium">{title ?? departmentId}</span>
        <Badge variant="outline" className="text-[10px]">
          {stepStatus ?? "pending"}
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
