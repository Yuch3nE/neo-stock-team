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

function RoundDivider({ round, total }: { round: number; total?: number | null }) {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="h-px flex-1 bg-amber-500/30" />
      <span className="rounded-full bg-amber-500/10 px-4 py-1 text-sm font-bold text-amber-600 dark:text-amber-400">
        第 {round} 轮{total ? ` / 共 ${total} 轮` : ""}
      </span>
      <div className="h-px flex-1 bg-amber-500/30" />
    </div>
  );
}

function VerdictDivider() {
  return (
    <div className="flex items-center gap-3 py-3">
      <div className="h-px flex-1 bg-blue-500/40" />
      <span className="rounded-full bg-blue-500/15 px-4 py-1 text-sm font-bold text-blue-600 dark:text-blue-400">
        ⚖️ 最终裁决
      </span>
      <div className="h-px flex-1 bg-blue-500/40" />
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
        <div className="mb-3 flex items-center gap-2">
          <span className="text-lg">{meta.emoji}</span>
          <span className={cn("text-sm font-bold", meta.textCls)}>{meta.label}</span>
          <span className="text-xs text-muted-foreground">({message.agentName})</span>
          {message.isStreaming ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
        </div>
        {message.content ? (
          <div className="prose prose-sm dark:prose-invert max-w-none">
            <MarkdownRenderer content={message.content} />
          </div>
        ) : (
          <div className="text-sm text-muted-foreground">{message.isStreaming ? "生成中…" : "等待输出…"}</div>
        )}
      </div>
    </div>
  );
}

interface DebateTimelineProps {
  messages: DebateMessage[];
  totalRounds?: number | null;
}

export function DebateTimeline({ messages, totalRounds }: DebateTimelineProps) {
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
    <div className="relative flex flex-col gap-4">
      {/* vertical timeline line */}
      <div className="absolute bottom-0 left-[4.5px] top-0 w-px bg-border/60" />

      {sortedRounds.map(([round, msgs]) => (
        <div key={round} className="flex flex-col gap-4">
          <RoundDivider round={round} total={totalRounds} />
          {msgs.map((msg, i) => (
            <MessageCard key={`${round}-${msg.role}-${i}`} message={msg} />
          ))}
        </div>
      ))}

      {verdict ? (
        <div className="flex flex-col gap-4">
          <VerdictDivider />
          <MessageCard message={verdict} />
        </div>
      ) : null}
    </div>
  );
}
