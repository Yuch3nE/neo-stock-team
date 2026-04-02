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

  // 1. 获取其它 Step 已占用的部门和 Agent
  const usedAgents = new Set(steps.filter(s => s.id !== step.id && s.agent).map(s => s.agent));
  const usedDepartments = new Set(steps.filter(s => s.id !== step.id && s.department).map(s => s.department));

  const availableAgents = agents?.filter(a => !usedAgents.has(a.id)) ?? [];
  const availableDepartments = departments?.filter(d => !usedDepartments.has(d.id)) ?? [];

  // 获取显示的名称映射
  function getStepName(sid: string) {
    if (sid === "__start__") return "开始节点";
    if (sid === "__end__") return "结束节点";
    
    const targetStep = steps.find(s => s.id === sid);
    if (!targetStep) return sid;

    if (targetStep.department && departments) {
      const d = departments.find(d => d.id === targetStep.department);
      if (d) return `部门: ${d.name}`;
    }
    if (targetStep.agent && agents) {
      const a = agents.find(a => a.id === targetStep.agent);
      if (a) return `Agent: ${a.name}`;
    }
    return `节点: ${sid}`;
  }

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

  // 包含前置节点的候选项，加入特殊的 Start 和 End 控制项
  const dependOptions = ["__start__", ...otherStepIds, "__end__"];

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
            <option value="">— 选择 Agent (已过滤被占用的) —</option>
            {availableAgents.map((a) => (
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
            <option value="">— 选择 Department (已过滤被占用的) —</option>
            {availableDepartments.map((d) => (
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
              跳至: {getStepName(sid)}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-3 pt-2">
        <Label className="text-xs font-semibold text-blue-600 dark:text-blue-400">依赖关系 (depends_on)</Label>
        <p className="text-[10px] text-muted-foreground leading-relaxed">
          点击节点标签进行连线，选中表示当前节点依赖于它。选择开始/结束产生可视化连线。
        </p>
        
        <div className="flex flex-wrap gap-2 pt-1">
          {dependOptions.map((sid) => {
            const isSelected = step.depends_on.includes(sid);
            return (
              <Badge
                key={`dep-${sid}`}
                variant={isSelected ? "default" : "outline"}
                className={`cursor-pointer transition-all hover:opacity-80 px-2.5 py-1 ${isSelected ? "bg-blue-600 hover:bg-blue-700" : "hover:bg-blue-50"}`}
                onClick={() => toggleDependency(sid)}
              >
                {getStepName(sid)}
              </Badge>
            );
          })}
        </div>
      </div>
    </div>
  );
}
