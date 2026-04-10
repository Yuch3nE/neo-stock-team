"use client";

import { useState } from "react";
import { CircleDashed } from "lucide-react";
import { DagPreview } from "@/components/workflows/dag-preview";
import { StreamingPanel } from "./streaming-panel";
import { useRunStore } from "@/stores/run-store";
import { WorkspaceEmptyState } from "@/components/workspace/workspace-empty-state";
import { WorkspacePanel } from "@/components/workspace/workspace-panel";
import { cn } from "@/lib/utils";
import type { StepConfig } from "@/types/api";

interface RunSplitViewProps {
  steps: StepConfig[];
  departments: Array<{ id: string; name: string; work_mode?: string }>;
  collectorAttached?: boolean;
  collectorName?: string;
  heightClassName?: string;
}

export function RunSplitView({ steps, departments, collectorAttached, collectorName, heightClassName = "h-[calc(100vh-220px)] min-h-[600px]" }: RunSplitViewProps) {
  const stepStatuses = useRunStore((s) => s.stepStatuses);
  const discoveredDepartments = useRunStore((s) => s.discoveredDepartments);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  // 合并 prop 传入的 departments 和 SSE 事件中发现的 departments（去重），collector 排最前，synthesizer 排最后
  const allDeptIds = new Set(departments.map((d) => d.id));
  const merged: Array<{ id: string; name: string; work_mode?: string }> = [...departments, ...discoveredDepartments.filter((d) => !allDeptIds.has(d.id))];
  const mergedDepartments = merged.sort((a, b) => {
    if (a.id === "__collector__") return -1;
    if (b.id === "__collector__") return 1;
    if (a.id === "__synthesizer__") return 1;
    if (b.id === "__synthesizer__") return -1;
    return 0;
  });

  const handleNodeClick = (stepId: string) => {
    setSelectedStepId((prev) => (prev === stepId ? null : stepId));
  };

  const displayDepartments = selectedStepId
    ? mergedDepartments.filter((dept) => {
        // collector / synthesizer department 直接按 dept.id 匹配
        if (dept.id === "__collector__") return selectedStepId === "__collector__";
        if (dept.id === "__synthesizer__") return selectedStepId === "__synthesizer__";
        const step = steps.find((s) => s.department === dept.id);
        return step?.id === selectedStepId;
      })
    : mergedDepartments;

  return (
    <div className={cn("flex gap-4", heightClassName)}>
      <WorkspacePanel
        title="DAG 状态"
        description="点击节点查看对应输出"
        className="w-[35%] min-w-[350px] overflow-hidden"
        contentClassName="flex flex-1 flex-col pt-0"
      >
        <div className="relative w-full flex-1 overflow-hidden rounded-lg bg-muted/30" style={{ minHeight: 0 }}>
          <div className="absolute inset-0">
            <DagPreview steps={steps} stepStatuses={stepStatuses} onNodeClick={handleNodeClick} selectedStepId={selectedStepId} collectorAttached={collectorAttached} collectorName={collectorName} height="100%" />
          </div>
        </div>
      </WorkspacePanel>

      <WorkspacePanel
        title={selectedStepId ? `输出流 (仅显示节点: ${selectedStepId})` : "输出流"}
        description="按部门查看当前运行产生的实时输出。"
        className="flex-1 overflow-hidden"
        contentClassName="flex flex-1 flex-col gap-4 overflow-y-auto pr-2"
      >
        {displayDepartments.length === 0 ? (
          <WorkspaceEmptyState
            icon={CircleDashed}
            title={selectedStepId ? "该节点暂无输出" : "等待中"}
            description={selectedStepId ? "当前选中的节点还没有产生可展示输出。" : "运行开始后，这里会出现各部门的流式输出。"}
            className="flex-1"
          />
        ) : (
          displayDepartments.map((dept) => {
            const step = dept.id === "__collector__"
              ? steps.find((s) => s.id === "__collector__")
              : dept.id === "__synthesizer__"
                ? undefined
                : steps.find((s) => s.department === dept.id);
            return (
              <div key={dept.id} className="min-h-[250px] flex-1 overflow-hidden rounded-md border border-border/60 bg-background">
                <StreamingPanel departmentId={dept.id} stepId={step?.id} title={dept.name} workMode={dept.work_mode} />
              </div>
            );
          })
        )}
      </WorkspacePanel>
    </div>
  );
}
