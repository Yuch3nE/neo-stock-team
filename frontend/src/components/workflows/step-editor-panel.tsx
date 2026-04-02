"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useAgents } from "@/hooks/use-agents";
import { useDepartments } from "@/hooks/use-departments";
import type { StepConfig } from "@/types/api";

interface StepEditorPanelProps {
  steps: StepConfig[];
  stepIndex: number;
  step: StepConfig;
  onUpdate: (patch: Partial<StepConfig>) => void;
  onRemove: () => void;
}

export function StepEditorPanel({ steps, stepIndex, step, onUpdate, onRemove }: StepEditorPanelProps) {
  const { data: agents } = useAgents();
  const { data: departments } = useDepartments();

  const targetType = step.department ? "department" : "agent";
  const otherStepIds = steps.filter((s) => s.id !== step.id).map((s) => s.id);

  function handleTargetTypeChange(type: "agent" | "department") {
    if (type === "agent") {
      onUpdate({ agent: undefined, department: undefined });
    } else {
      onUpdate({ department: undefined, agent: undefined });
    }
  }

  function toggleDependency(depId: string) {
    if (step.depends_on.includes(depId)) {
      onUpdate({ depends_on: step.depends_on.filter((id) => id !== depId) });
    } else {
      onUpdate({ depends_on: [...step.depends_on, depId] });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-primary">Node {stepIndex + 1}</span>
        <Button type="button" size="sm" variant="destructive" onClick={onRemove} className="h-8">
          <Trash2 className="h-4 w-4 mr-1" />
          移除该节点
        </Button>
      </div>

      <div className="space-y-3">
        <Label className="text-xs font-semibold">Step ID</Label>
        <Input 
          value={step.id} 
          onChange={(e) => onUpdate({ id: e.target.value })} 
          className="h-9 text-sm font-mono" 
        />
        <p className="text-[10px] text-muted-foreground">用于在 DAG 中唯一标识此步骤</p>
      </div>

      <div className="space-y-3">
        <Label className="text-xs font-semibold">分配目标</Label>
        <select
          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          value={targetType}
          onChange={(e) => handleTargetTypeChange(e.target.value as "agent" | "department")}
        >
          <option value="agent">单个 Agent</option>
          <option value="department">整个 Department</option>
        </select>

        {targetType === "agent" ? (
          <select
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            value={step.agent ?? ""}
            onChange={(e) => onUpdate({ agent: e.target.value || undefined })}
          >
            <option value="">— 选择 Agent —</option>
            {agents?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        ) : (
          <select
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            value={step.department ?? ""}
            onChange={(e) => onUpdate({ department: e.target.value || undefined })}
          >
            <option value="">— 选择 Department —</option>
            {departments?.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="space-y-3">
        <Label className="text-xs font-semibold text-orange-600 dark:text-orange-400">异常处理 (on_failure)</Label>
        <select
          className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          value={step.on_failure ?? ""}
          onChange={(e) => onUpdate({ on_failure: e.target.value || undefined })}
        >
          <option value="">— 默认: 立即停止整个 Workflow —</option>
          <option value="continue">Continue: 忽略错误并继续</option>
          {otherStepIds.map((sid) => (
            <option key={`fail-${sid}`} value={sid}>
              跳至: {sid}
            </option>
          ))}
        </select>
        <p className="text-[10px] text-muted-foreground">当此节点执行失败时，流程的下一步走向</p>
      </div>

      <div className="space-y-3 pt-2">
        <Label className="text-xs font-semibold text-blue-600 dark:text-blue-400">依赖前置节点 (depends_on)</Label>
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          只有当选中的所有前置节点都执行成功后，当前节点才会开始执行。点击下方的节点 ID 来切换依赖状态。
        </p>
        
        {otherStepIds.length === 0 ? (
          <div className="text-sm text-muted-foreground italic bg-muted/30 p-3 rounded-md text-center">
            无其他可用节点
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 pt-1">
            {otherStepIds.map((sid) => {
              const isSelected = step.depends_on.includes(sid);
              return (
                <Badge
                  key={`dep-${sid}`}
                  variant={isSelected ? "default" : "outline"}
                  className={`cursor-pointer transition-all hover:opacity-80 px-2.5 py-1 ${isSelected ? "bg-blue-600 hover:bg-blue-700" : "hover:bg-blue-50"}`}
                  onClick={() => toggleDependency(sid)}
                >
                  {sid}
                </Badge>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
