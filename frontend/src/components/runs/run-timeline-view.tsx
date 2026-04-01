"use client";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useRunStore } from "@/stores/run-store";
import type { SSEEvent } from "@/types/api";

function EventRow({ event }: { event: SSEEvent }) {
  const { event_type, data, seq } = event;

  const label = event_type.split(".").slice(-1)[0];
  const isDelta = event_type === "agent.streaming_delta";
  const isStart = event_type.includes("start");
  const isEnd = event_type.includes("completed") || event_type.includes("end");

  let badgeVariant: "default" | "secondary" | "destructive" | "outline" = "outline";
  if (isStart) badgeVariant = "secondary";
  if (isEnd) badgeVariant = "default";
  if (event_type.includes("failed")) badgeVariant = "destructive";

  return (
    <div className={`flex items-start gap-2 py-1 ${isDelta ? "opacity-60" : ""}`}>
      <span className="w-8 flex-shrink-0 text-[10px] text-muted-foreground">{seq > 0 ? `#${seq}` : "~"}</span>
      <Badge variant={badgeVariant} className="h-4 shrink-0 text-[10px]">
        {label}
      </Badge>
      <span className="text-xs break-all">
        {isDelta
          ? ((data.delta as string) ?? "")
          : ((data.content as string) ?? (data.message as string) ?? JSON.stringify(data).slice(0, 100))}
      </span>
    </div>
  );
}

export function RunTimelineView() {
  const events = useRunStore((s) => s.events);

  return (
    <ScrollArea className="h-full rounded-lg border">
      <div className="space-y-0.5 p-3">
        {events.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">等待事件…</p>}
        {events.map((evt, i) => (
          <EventRow key={`${evt.seq}-${i}`} event={evt} />
        ))}
      </div>
    </ScrollArea>
  );
}
