"use client";

import { DagPreview } from "@/components/workflows/dag-preview";
import { StreamingPanel } from "./streaming-panel";
import { useRunStore } from "@/stores/run-store";
import type { StepConfig } from "@/types/api";

interface RunSplitViewProps {
  steps: StepConfig[];
  departments: Array<{ id: string; name: string }>;
}

export function RunSplitView({ steps, departments }: RunSplitViewProps) {
  const stepStatuses = useRunStore((s) => s.stepStatuses);
  const discoveredDepartments = useRunStore((s) => s.discoveredDepartments);

  // 合并 prop 传入的 departments 和 SSE 事件中发现的 departments（去重）
  const allDeptIds = new Set(departments.map((d) => d.id));
  const mergedDepartments = [
    ...departments,
    ...discoveredDepartments.filter((d) => !allDeptIds.has(d.id)),
  ];

  return (
    <div className="flex h-[600px] gap-4">
      {/* 左：DAG 状态 */}
      <div className="flex w-[35%] flex-col rounded-lg border bg-card p-4 shadow-sm overflow-hidden">
        <h3 className="mb-4 text-base font-semibold">DAG 状态</h3>
        <div className="flex-1 w-full bg-slate-50/50 dark:bg-slate-900/50 rounded-lg">
          <DagPreview steps={steps} stepStatuses={stepStatuses} />
        </div>
      </div>

      {/* 右：各 Department streaming */}
      <div className="flex flex-1 flex-col rounded-lg border bg-card p-4 shadow-sm overflow-hidden">
        <h3 className="mb-4 text-base font-semibold">输出流</h3>
        <div className="flex-1 flex flex-col gap-4 overflow-y-auto pr-2 scrollbar-thin">
          {mergedDepartments.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground bg-muted/20">
              等待中...
            </div>
          ) : (
            mergedDepartments.map((dept) => {
              const step = steps.find((s) => s.department === dept.id);
              return (
                <div key={dept.id} className="min-h-[250px] border border-border/60 rounded-md overflow-hidden bg-background">
                  <StreamingPanel departmentId={dept.id} stepId={step?.id} title={dept.name} />
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
