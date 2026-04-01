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
    <div className={`flex gap-2 items-start py-1 ${isDelta ? "opacity-60" : ""}`}>
      <span className="text-[10px] text-muted-foreground w-8 flex-shrink-0">
        {seq > 0 ? `#${seq}` : "~"}
      </span>
      <Badge variant={badgeVariant} className="text-[10px] shrink-0 h-4">
        {label}
      </Badge>
      <span className="text-xs break-all">
        {isDelta
          ? (data.delta as string ?? "")
          : (data.content as string ?? data.message as string ?? JSON.stringify(data).slice(0, 100))}
      </span>
    </div>
  );
}

export function RunTimelineView() {
  const events = useRunStore((s) => s.events);

  return (
    <ScrollArea className="h-full border rounded-lg">
      <div className="p-3 space-y-0.5">
        {events.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">等待事件…</p>
        )}
        {events.map((evt, i) => (
          <EventRow key={`${evt.seq}-${i}`} event={evt} />
        ))}
      </div>
    </ScrollArea>
  );
}
