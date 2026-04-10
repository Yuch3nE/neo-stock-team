"use client";

import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Activity, ArrowRight, CheckCircle2, Clock3, Loader2, XCircle } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import type { WorkflowRunResponse } from "@/types/api";

interface RunProgressBannerProps {
  runId: string | null;
  workflowName?: string | null;
  status: WorkflowRunResponse["status"] | null;
  currentStepId?: string | null;
  startedAt?: string | null;
  totalSteps: number;
  completedSteps: number;
  runningSteps: number;
  failedSteps: number;
  pendingSteps: number;
}

function StatChip({
  icon: Icon,
  label,
  value,
  className,
  iconClassName,
}: {
  icon: typeof Clock3;
  label: string;
  value: number;
  className?: string;
  iconClassName?: string;
}) {
  if (value === 0) return null;
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-xs", className)}>
      <Icon className={cn("h-3.5 w-3.5", iconClassName)} />
      <span className="tabular-nums font-medium">{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </span>
  );
}

export function RunProgressBanner({
  runId,
  workflowName,
  status,
  currentStepId,
  startedAt,
  totalSteps,
  completedSteps,
  runningSteps,
  failedSteps,
  pendingSteps,
}: RunProgressBannerProps) {
  if (!runId || !status) {
    return null;
  }

  const terminalSteps = completedSteps + failedSteps;
  const progress = totalSteps > 0 ? Math.round((terminalSteps / totalSteps) * 100) : 0;

  return (
    <div className="rounded-2xl border border-border/60 bg-gradient-to-r from-primary/[0.04] via-card to-card px-5 py-4 shadow-sm">
      {/* 第一行：标题 + 状态 + 查看详情 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Activity className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold">{workflowName ?? "未命名 Workflow"}</span>
          <Badge variant={runStatusVariant(status)}>{runStatusLabel(status)}</Badge>
          <span className="font-mono text-xs text-muted-foreground">{runId.slice(0, 8)}…</span>
          {startedAt && (
            <span className="text-xs text-muted-foreground">
              · {formatDistanceToNow(new Date(startedAt), { addSuffix: true, locale: zhCN })}
            </span>
          )}
        </div>
        <Link href={`/runs/${runId}`}>
          <Button variant="outline" size="sm" className="gap-1.5">
            查看详情
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        </Link>
      </div>

      {/* 第二行：进度条 + 内联统计 */}
      <div className="mt-3 flex items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <StatChip icon={CheckCircle2} label="完成" value={completedSteps} className="text-foreground" />
          <StatChip icon={Loader2} label="运行中" value={runningSteps} className="text-primary" iconClassName="animate-spin" />
          <StatChip icon={Clock3} label="等待" value={pendingSteps} className="text-muted-foreground" />
          <StatChip icon={XCircle} label="失败" value={failedSteps} className="text-destructive" />
          <span className="text-xs tabular-nums text-muted-foreground">{progress}%</span>
        </div>
      </div>

      {currentStepId && (
        <div className="mt-2 text-xs text-muted-foreground">
          当前 Step: <span className="font-medium text-foreground">{currentStepId}</span>
        </div>
      )}
    </div>
  );
}
