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
  const stepStatus = useRunStore((s) =>
    Object.entries(s.stepStatuses).find(([, v]) => v)?.[1]
  );

  return (
    <div className="border rounded-lg flex flex-col h-full">
      <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/40">
        <span className="text-sm font-medium truncate">{title ?? departmentId}</span>
        <Badge variant="outline" className="text-[10px]">{stepStatus ?? "pending"}</Badge>
      </div>
      <ScrollArea className="flex-1 p-3">
        {delta ? (
          <pre className="text-xs whitespace-pre-wrap font-mono leading-relaxed">{delta}</pre>
        ) : (
          <p className="text-xs text-muted-foreground">等待输出…</p>
        )}
      </ScrollArea>
    </div>
  );
}
