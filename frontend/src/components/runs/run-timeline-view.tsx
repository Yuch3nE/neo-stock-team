"use client";

import { useEffect, useRef, useMemo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useRunStore } from "@/stores/run-store";
import type { SSEEvent } from "@/types/api";
import { Loader2 } from "lucide-react";

const EVENT_LABELS: Record<string, string> = {
  "agent.llm_start": "LLM 开始",
  "agent.llm_end": "LLM 完成",
  "agent.tool_calling": "调用工具",
  "agent.tool_result": "工具结果",
  "agent.completed": "Agent 完成",
  "department.start": "部门开始",
  "department.member_start": "成员开始",
  "department.member_completed": "成员完成",
  "department.manager_start": "经理开始",
  "department.completed": "部门完成",
  "debate.round_start": "辩论轮次",
  "debate.judge_evaluation": "评审评估",
  "debate.judge_verdict": "评审裁决",
  "workflow.completed": "运行完成",
  "workflow.failed": "运行失败",
  "workflow.cancelled": "运行取消",
};

function EventRow({ event, index }: { event: SSEEvent; index: number }) {
  const { event_type, data } = event;

  const label = EVENT_LABELS[event_type] ?? event_type.split(".").slice(-1)[0];
  const isStart = event_type.includes("start");
  const isEnd = event_type.includes("completed") || event_type.includes("end");

  let badgeVariant: "default" | "secondary" | "destructive" | "outline" = "outline";
  if (isStart) badgeVariant = "secondary";
  if (isEnd) badgeVariant = "default";
  if (event_type.includes("failed")) badgeVariant = "destructive";

  // 构建描述文本
  let description = "";
  if (data.department_id) description += `[${(data.department_name as string) ?? (data.department_id as string)}] `;
  if (data.agent_name) description += `${data.agent_name as string} `;
  if (data.content) description += data.content as string;
  else if (data.message) description += data.message as string;
  else if (data.step_id) description += `step: ${data.step_id as string}`;
  if (!description) description = JSON.stringify(data).slice(0, 120);

  return (
    <div className="flex items-start gap-2 py-1.5 border-b border-border/40 last:border-0">
      <span className="w-8 flex-shrink-0 text-[10px] font-mono text-muted-foreground">#{index + 1}</span>
      <Badge variant={badgeVariant} className="h-4 shrink-0 text-[10px]">
        {label}
      </Badge>
      <span className="text-xs break-all text-muted-foreground">{description}</span>
    </div>
  );
}

export function RunTimelineView() {
  const events = useRunStore((s) => s.events);
  const streamingActive = useRunStore((s) => s.streamingActive);
  const bottomRef = useRef<HTMLDivElement>(null);

  // 过滤掉 streaming_delta 事件
  const filteredEvents = useMemo(
    () => events.filter((e) => e.event_type !== "agent.streaming_delta"),
    [events]
  );

  // 检查是否有正在输出的部门
  const hasActiveStreaming = Object.values(streamingActive).some(Boolean);

  // 自动滚动到底部
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [filteredEvents.length, hasActiveStreaming]);

  return (
    <ScrollArea className="h-full rounded-lg border">
      <div className="flex flex-col p-3">
        {filteredEvents.length === 0 && !hasActiveStreaming && (
          <p className="py-4 text-center text-xs text-muted-foreground">等待事件…</p>
        )}
        {filteredEvents.map((evt, i) => (
          <EventRow key={`${evt.seq}-${i}`} event={evt} index={i} />
        ))}
        {hasActiveStreaming && (
          <div className="flex items-center gap-2 py-2 text-xs text-primary">
            <Loader2 className="h-3 w-3 animate-spin" />
            <span>正在输出中…</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </ScrollArea>
  );
}
