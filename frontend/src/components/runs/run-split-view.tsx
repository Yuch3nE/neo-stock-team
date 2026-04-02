"use client";

import { useState } from "react";
import { DagPreview } from "@/components/workflows/dag-preview";
import { StreamingPanel } from "./streaming-panel";
import { useRunStore } from "@/stores/run-store";
import { cn } from "@/lib/utils";
import type { StepConfig } from "@/types/api";

interface RunSplitViewProps {
  steps: StepConfig[];
  departments: Array<{ id: string; name: string }>;
  heightClassName?: string;
}

export function RunSplitView({
  steps,
  departments,
  heightClassName = "h-[calc(100vh-220px)] min-h-[600px]",
}: RunSplitViewProps) {
  const stepStatuses = useRunStore((s) => s.stepStatuses);
  const discoveredDepartments = useRunStore((s) => s.discoveredDepartments);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  // 合并 prop 传入的 departments 和 SSE 事件中发现的 departments（去重）
  const allDeptIds = new Set(departments.map((d) => d.id));
  const mergedDepartments = [
    ...departments,
    ...discoveredDepartments.filter((d) => !allDeptIds.has(d.id)),
  ];

  const handleNodeClick = (stepId: string) => {
    setSelectedStepId((prev) => (prev === stepId ? null : stepId));
  };

  const displayDepartments = selectedStepId
    ? mergedDepartments.filter((dept) => {
        const step = steps.find((s) => s.department === dept.id);
        return step?.id === selectedStepId;
      })
    : mergedDepartments;

  return (
    <div className={cn("flex gap-4", heightClassName)}>
      {/* 左：DAG 状态 */}
      <div className="flex w-[35%] min-w-[350px] flex-col rounded-lg border bg-card p-4 shadow-sm overflow-hidden">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold">DAG 状态</h3>
          <span className="text-xs text-muted-foreground">点击节点查看对应输出</span>
        </div>
        <div className="relative flex-1 w-full bg-slate-50/50 dark:bg-slate-900/50 rounded-lg overflow-hidden" style={{ minHeight: 0 }}>
          <div className="absolute inset-0">
            <DagPreview steps={steps} stepStatuses={stepStatuses} onNodeClick={handleNodeClick} selectedStepId={selectedStepId} height="100%" />
          </div>
        </div>
      </div>

      {/* 右：各 Department streaming */}
      <div className="flex flex-1 flex-col rounded-lg border bg-card p-4 shadow-sm overflow-hidden">
        <h3 className="mb-4 text-base font-semibold">{selectedStepId ? `输出流 (仅显示节点: ${selectedStepId})` : "输出流"}</h3>
        <div className="flex-1 flex flex-col gap-4 overflow-y-auto pr-2 scrollbar-thin">
          {displayDepartments.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground bg-muted/20">
              {selectedStepId ? "该节点暂无输出..." : "等待中..."}
            </div>
          ) : (
            displayDepartments.map((dept) => {
              const step = steps.find((s) => s.department === dept.id);
              return (
                <div key={dept.id} className="min-h-[250px] flex-1 border border-border/60 rounded-md overflow-hidden bg-background">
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
