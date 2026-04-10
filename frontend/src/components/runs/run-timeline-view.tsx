"use client";

import { useEffect, useRef, useMemo } from "react";
import { format } from "date-fns";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { useRunStore } from "@/stores/run-store";
import type { SSEEvent } from "@/types/api";
import { Loader2 } from "lucide-react";

const EVENT_LABELS: Record<string, string> = {
  "agent.llm_start": "模型调用",
  "agent.llm_end": "模型返回",
  "agent.tool_calling": "调用工具",
  "agent.tool_result": "工具返回",
  "agent.completed": "Agent 完成",
  "department.start": "部门启动",
  "department.member_start": "成员开始执行",
  "department.member_completed": "成员执行完毕",
  "department.manager_start": "经理收口",
  "department.completed": "部门完成",
  "debate.round_start": "辩论第 N 轮",
  "debate.judge_evaluation": "裁判评估",
  "debate.judge_verdict": "裁判裁决",
  "workflow.completed": "工作流完成",
  "workflow.synthesizing": "报告归纳",
  "workflow.failed": "工作流失败",
  "workflow.cancelled": "工作流取消",
};

/** 低价值事件类型，时间线中隐藏 */
const HIDDEN_EVENT_TYPES = new Set(["agent.llm_start", "agent.llm_end"]);

function buildDescription(event_type: string, data: Record<string, unknown>): string {
  const deptName = (data.department_name as string) || (data.department_id as string) || "";
  const agentName = data.agent_name as string;
  const prefix = deptName ? `[${deptName}] ` : "";

  switch (event_type) {
    case "department.start":
      return `${prefix}开始执行`;
    case "department.member_start":
      return `${prefix}${agentName ?? "成员"} 开始工作`;
    case "department.member_completed":
      return `${prefix}${agentName ?? "成员"} 完成工作`;
    case "department.manager_start":
      return `${prefix}${(data.manager_name as string) ?? "经理"} 开始收口`;
    case "department.completed": {
      const failed = data.failed as boolean;
      return `${prefix}${failed ? "执行失败" : "执行完成"}`;
    }
    case "agent.tool_calling":
      return `${prefix}${agentName ? agentName + " " : ""}调用 ${(data.tool_name as string) ?? "工具"}`;
    case "agent.tool_result":
      return `${prefix}${(data.tool_name as string) ?? "工具"} 返回结果`;
    case "agent.completed":
      return `${prefix}${agentName ?? "Agent"} 完成`;
    case "debate.round_start":
      return `${prefix}第 ${(data.round as number) ?? "?"} 轮辩论开始`;
    case "debate.judge_evaluation":
      return `${prefix}裁判评估中`;
    case "debate.judge_verdict":
      return `${prefix}裁判做出裁决`;
    case "workflow.completed":
      return "工作流运行成功完成";
    case "workflow.synthesizing":
      return "正在归纳各部门结论，生成综合报告…";
    case "workflow.failed":
      return "工作流运行失败";
    case "workflow.cancelled":
      return "工作流运行被取消";
    default: {
      let desc = prefix;
      if (agentName) desc += `${agentName} `;
      if (data.content) desc += data.content as string;
      else if (data.message) desc += data.message as string;
      if (!desc.trim()) desc = JSON.stringify(data).slice(0, 120);
      return desc;
    }
  }
}

function EventRow({ event }: { event: SSEEvent }) {
  const { event_type, data, receivedAt } = event;

  const label = EVENT_LABELS[event_type] ?? event_type.split(".").slice(-1)[0];
  const isStart = event_type.includes("start");
  const isEnd = event_type.includes("completed") || event_type.includes("end");
  const isFailed = event_type.includes("failed");

  let badgeVariant: "default" | "secondary" | "destructive" | "outline" = "outline";
  if (isStart) badgeVariant = "secondary";
  if (isEnd) badgeVariant = "default";
  if (isFailed) badgeVariant = "destructive";

  // 时间戳
  const timeStr = receivedAt ? format(new Date(receivedAt), "HH:mm:ss") : "";

  const description = buildDescription(event_type, data);

  // 失败原因
  const failureReason = isFailed ? ((data.failure_reason as string) || (data.error as string) || "") : null;

  return (
    <div className="flex items-start gap-2 border-b border-border/40 py-1.5 last:border-0">
      <span className="w-14 flex-shrink-0 font-mono text-[10px] text-muted-foreground">{timeStr}</span>
      <Badge variant={badgeVariant} className="h-4 shrink-0 text-[10px]">
        {label}
      </Badge>
      <div className="flex flex-col gap-0.5">
        <span className="text-xs break-all text-muted-foreground">{description}</span>
        {failureReason && <span className="text-xs break-all text-destructive">{failureReason}</span>}
      </div>
    </div>
  );
}

export function RunTimelineView() {
  const events = useRunStore((s) => s.events);
  const streamingActive = useRunStore((s) => s.streamingActive);
  const bottomRef = useRef<HTMLDivElement>(null);

  // 过滤掉 streaming_delta 和低价值事件
  const filteredEvents = useMemo(
    () => events.filter((e) => e.event_type !== "agent.streaming_delta" && !HIDDEN_EVENT_TYPES.has(e.event_type)),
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
        {filteredEvents.length === 0 && !hasActiveStreaming && <p className="py-4 text-center text-xs text-muted-foreground">等待事件…</p>}
        {filteredEvents.map((evt, i) => (
          <EventRow key={`${evt.seq}-${i}`} event={evt} />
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
