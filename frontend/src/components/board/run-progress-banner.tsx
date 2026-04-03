"use client";

import { formatDistanceToNow } from "date-fns";
import { zhCN } from "date-fns/locale";
import { Activity, ArrowRight, CheckCircle2, Clock3, Loader2, XCircle } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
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

function MetricItem({
  label,
  value,
  icon: Icon,
  badgeVariant,
  iconClassName,
}: {
  label: string;
  value: number;
  icon: typeof Clock3;
  badgeVariant: "default" | "secondary" | "outline" | "destructive";
  iconClassName?: string;
}) {
  return (
    <div className="rounded-lg border border-border/50 bg-background/70 px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Icon className={cn("h-3.5 w-3.5", iconClassName)} />
          <span>{label}</span>
        </div>
        <Badge variant={badgeVariant}>{label}</Badge>
      </div>
      <div className="mt-3 text-lg font-semibold tabular-nums">{value}</div>
    </div>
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
    return (
      <Card className="border-border/60 bg-card/95 shadow-sm">
        <CardHeader>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Activity className="h-4 w-4" />
            <CardTitle className="text-base">当前运行</CardTitle>
          </div>
          <CardDescription>选择 Workflow 后即可从这里直接启动一次实时运行。</CardDescription>
        </CardHeader>
        <CardContent>
          <Empty className="border border-dashed border-border/70 bg-muted/20">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Activity className="size-4" />
              </EmptyMedia>
              <EmptyTitle>等待启动新的运行</EmptyTitle>
              <EmptyDescription>看板会在运行开始后展示阶段进度、当前 Step 和协作输出。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  const terminalSteps = completedSteps + failedSteps;
  const progress = totalSteps > 0 ? Math.round((terminalSteps / totalSteps) * 100) : 0;

  return (
    <Card className="border-border/60 bg-gradient-to-br from-primary/[0.06] via-card to-card shadow-sm">
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">运行进度看板</CardTitle>
            <CardDescription className="mt-1">
              {workflowName ?? "未命名 Workflow"}
              {startedAt ? (
                <>
                  {" "}
                  · 启动于
                  {formatDistanceToNow(new Date(startedAt), { addSuffix: true, locale: zhCN })}
                </>
              ) : null}
            </CardDescription>
          </div>
          <Badge variant={runStatusVariant(status)}>{runStatusLabel(status)}</Badge>
        </div>

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span className="font-mono text-foreground">{runId.slice(0, 8)}…</span>
              <span>当前 Step:</span>
              <span className="font-medium text-foreground">{currentStepId ?? "等待调度"}</span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>终态步骤进度</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${progress}%` }} />
              </div>
            </div>
          </div>

          <Link href={`/runs/${runId}`}>
            <Button variant="outline" className="gap-2">
              查看详情
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </CardHeader>

      <CardContent>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricItem label="已完成" value={completedSteps} icon={CheckCircle2} badgeVariant="default" />
          <MetricItem label="运行中" value={runningSteps} icon={Loader2} badgeVariant="secondary" iconClassName="animate-spin" />
          <MetricItem label="等待中" value={pendingSteps} icon={Clock3} badgeVariant="outline" />
          <MetricItem label="失败" value={failedSteps} icon={XCircle} badgeVariant="destructive" />
        </div>
      </CardContent>
    </Card>
  );
}
