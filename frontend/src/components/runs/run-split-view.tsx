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

  return (
    <div className="flex gap-4 h-[500px]">
      {/* 左：DAG 状态 */}
      <div className="w-1/3 flex flex-col">
        <h3 className="text-sm font-medium mb-2">DAG 状态</h3>
        <div className="flex-1">
          <DagPreview steps={steps} stepStatuses={stepStatuses} />
        </div>
      </div>

      {/* 右：各 Department streaming */}
      <div className="flex-1 flex flex-col gap-3 overflow-y-auto">
        <h3 className="text-sm font-medium">输出流</h3>
        {departments.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground text-sm border rounded-lg">
            运行后显示各 Department 输出
          </div>
        ) : (
          departments.map((dept) => (
            <div key={dept.id} className="h-48">
              <StreamingPanel departmentId={dept.id} title={dept.name} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
