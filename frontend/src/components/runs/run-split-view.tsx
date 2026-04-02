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
    <div className="flex h-[520px] gap-4">
      {/* 左：DAG 状态 */}
      <div className="flex w-1/3 flex-col">
        <h3 className="mb-2 text-sm font-medium">DAG 状态</h3>
        <div className="flex-1">
          <DagPreview steps={steps} stepStatuses={stepStatuses} />
        </div>
      </div>

      {/* 右：各 Department streaming */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto">
        <h3 className="text-sm font-medium">输出流</h3>
        {mergedDepartments.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border text-sm text-muted-foreground">运行后显示各 Department 输出</div>
        ) : (
          mergedDepartments.map((dept) => {
            const step = steps.find((s) => s.department === dept.id);
            return (
              <div key={dept.id} className="min-h-[200px]">
                <StreamingPanel departmentId={dept.id} stepId={step?.id} title={dept.name} />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
