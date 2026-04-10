"use client";

import { ArrowDown, ArrowUp, Loader2, Scale } from "lucide-react";
import { MarkdownRenderer } from "@/components/reports/markdown-renderer";
import { cn } from "@/lib/utils";
import type { DebateMessage } from "@/lib/workflow-collaboration";

const ROLE_META: Record<
  DebateMessage["role"],
  { emoji: string; label: string; Icon: typeof ArrowUp; dotCls: string; borderCls: string; bgCls: string; textCls: string }
> = {
  bull: {
    emoji: "🐂",
    label: "正方（看多）",
    Icon: ArrowUp,
    dotCls: "bg-emerald-500",
    borderCls: "border-emerald-500/30",
    bgCls: "bg-emerald-500/5",
    textCls: "text-emerald-600 dark:text-emerald-400",
  },
  bear: {
    emoji: "🐻",
    label: "反方（看空）",
    Icon: ArrowDown,
    dotCls: "bg-rose-500",
    borderCls: "border-rose-500/30",
    bgCls: "bg-rose-500/5",
    textCls: "text-rose-600 dark:text-rose-400",
  },
  judge: {
    emoji: "⚖️",
    label: "裁判",
    Icon: Scale,
    dotCls: "bg-blue-500",
    borderCls: "border-blue-500/30",
    bgCls: "bg-blue-500/5",
    textCls: "text-blue-600 dark:text-blue-400",
  },
};

function RoundDivider({ round }: { round: number }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="h-px flex-1 bg-amber-500/20" />
      <span className="rounded-full bg-amber-500/10 px-3 py-0.5 text-xs font-bold text-amber-600 dark:text-amber-400">
        Round {round}
      </span>
      <div className="h-px flex-1 bg-amber-500/20" />
    </div>
  );
}

function VerdictDivider() {
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="h-px flex-1 bg-blue-500/30" />
      <span className="rounded-full bg-blue-500/10 px-3 py-0.5 text-xs font-bold text-blue-600 dark:text-blue-400">
        最终裁决
      </span>
      <div className="h-px flex-1 bg-blue-500/30" />
    </div>
  );
}

function MessageCard({ message }: { message: DebateMessage }) {
  const meta = ROLE_META[message.role];

  return (
    <div className="relative pl-6">
      {/* timeline dot */}
      <div
        className={cn(
          "absolute left-0 top-3 h-2.5 w-2.5 rounded-full ring-2 ring-background",
          meta.dotCls,
          message.isStreaming && "animate-pulse"
        )}
      />
      {/* card */}
      <div className={cn("rounded-lg border p-4", meta.borderCls, meta.bgCls)}>
        <div className="mb-2 flex items-center gap-2">
          <span className="text-base">{meta.emoji}</span>
          <span className={cn("text-sm font-bold", meta.textCls)}>{message.agentName}</span>
          {message.isStreaming ? <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" /> : null}
        </div>
        {message.content ? (
          <MarkdownRenderer content={message.content} className="text-xs leading-6" />
        ) : (
          <div className="text-xs text-muted-foreground">{message.isStreaming ? "生成中…" : "等待输出…"}</div>
        )}
      </div>
    </div>
  );
}

interface DebateTimelineProps {
  messages: DebateMessage[];
  totalRounds?: number | null;
}

export function DebateTimeline({ messages }: DebateTimelineProps) {
  if (messages.length === 0) {
    return <div className="py-6 text-center text-xs text-muted-foreground">等待辩论开始…</div>;
  }

  // Separate verdict from round messages
  const roundMessages = messages.filter((m) => !m.isVerdict);
  const verdict = messages.find((m) => m.isVerdict);

  // Group by round
  const rounds = new Map<number, DebateMessage[]>();
  for (const msg of roundMessages) {
    const list = rounds.get(msg.round) || [];
    list.push(msg);
    rounds.set(msg.round, list);
  }
  const sortedRounds = [...rounds.entries()].sort(([a], [b]) => a - b);

  return (
    <div className="relative flex flex-col gap-3">
      {/* vertical timeline line */}
      <div className="absolute bottom-0 left-[4.5px] top-0 w-px bg-border/60" />

      {sortedRounds.map(([round, msgs]) => (
        <div key={round} className="flex flex-col gap-3">
          <RoundDivider round={round} />
          {msgs.map((msg, i) => (
            <MessageCard key={`${round}-${msg.role}-${i}`} message={msg} />
          ))}
        </div>
      ))}

      {verdict ? (
        <div className="flex flex-col gap-3">
          <VerdictDivider />
          <MessageCard message={verdict} />
        </div>
      ) : null}
    </div>
  );
}
