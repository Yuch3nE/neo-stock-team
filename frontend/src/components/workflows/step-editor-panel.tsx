"use client";

import { Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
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
  const otherStepIds = steps.filter((candidate) => candidate.id !== step.id).map((candidate) => candidate.id);
  const usedAgents = new Set(steps.filter((candidate) => candidate.id !== step.id && candidate.agent).map((candidate) => candidate.agent));
  const usedDepartments = new Set(
    steps.filter((candidate) => candidate.id !== step.id && candidate.department).map((candidate) => candidate.department)
  );
  const availableAgents = agents?.filter((agent) => !usedAgents.has(agent.id)) ?? [];
  const availableDepartments = departments?.filter((department) => !usedDepartments.has(department.id)) ?? [];
  const dependencyOptions = ["__start__", ...otherStepIds, "__end__"];

  function getStepName(stepId: string) {
    if (stepId === "__start__") return "开始节点";
    if (stepId === "__end__") return "结束节点";

    const targetStep = steps.find((candidate) => candidate.id === stepId);
    if (!targetStep) return stepId;

    if (targetStep.department && departments) {
      const department = departments.find((candidate) => candidate.id === targetStep.department);
      if (department) return `部门: ${department.name}`;
    }
    if (targetStep.agent && agents) {
      const agent = agents.find((candidate) => candidate.id === targetStep.agent);
      if (agent) return `Agent: ${agent.name}`;
    }
    return `节点: ${stepId}`;
  }

  function handleTargetTypeChange(values: string[]) {
    const nextType = values[0] as "agent" | "department" | undefined;
    if (!nextType) {
      return;
    }
    if (nextType === "agent") {
      onUpdate({ agent: undefined, department: undefined });
      return;
    }
    onUpdate({ department: undefined, agent: undefined });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <Badge variant="outline">Node {stepIndex + 1}</Badge>
        <Button type="button" size="sm" variant="destructive" onClick={onRemove}>
          <Trash2 className="h-4 w-4" />
          移除该节点
        </Button>
      </div>

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="step-id">Step ID</FieldLabel>
          <Input id="step-id" value={step.id} onChange={(event) => onUpdate({ id: event.target.value })} className="font-mono text-sm" />
        </Field>

        <Field>
          <FieldContent>
            <FieldLabel>分配目标</FieldLabel>
            <FieldDescription>一个步骤只能绑定单个 Agent 或 Department，已分配给其他步骤的选项不显示。</FieldDescription>
          </FieldContent>
          <ToggleGroup variant="outline" value={[targetType]} onValueChange={handleTargetTypeChange}>
            <ToggleGroupItem value="agent">单个 Agent</ToggleGroupItem>
            <ToggleGroupItem value="department">整个 Department</ToggleGroupItem>
          </ToggleGroup>
        </Field>

        {targetType === "agent" ? (
          <Field>
            <FieldLabel>选择 Agent</FieldLabel>
            <Select
              value={step.agent ?? "__none__"}
              onValueChange={(value) => onUpdate({ agent: !value || value === "__none__" ? undefined : value })}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择 Agent">
                  {step.agent
                    ? (agents?.find((a) => a.id === step.agent)?.name ?? "加载中…")
                    : "— 未指定 —"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— 未指定 —</SelectItem>
                {availableAgents.map((agent) => (
                  <SelectItem key={agent.id} value={agent.id}>
                    {agent.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : (
          <Field>
            <FieldLabel>选择 Department</FieldLabel>
            <Select
              value={step.department ?? "__none__"}
              onValueChange={(value) => onUpdate({ department: !value || value === "__none__" ? undefined : value })}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="选择 Department">
                  {step.department
                    ? (departments?.find((d) => d.id === step.department)?.name ?? "加载中…")
                    : "— 未指定 —"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">— 未指定 —</SelectItem>
                {availableDepartments.map((department) => (
                  <SelectItem key={department.id} value={department.id}>
                    {department.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        )}

        <Field>
          <FieldContent>
            <FieldLabel>异常处理 (on_failure)</FieldLabel>
            <FieldDescription>默认会立即停止整个 Workflow，也可以忽略错误或跳转到下一个节点。</FieldDescription>
          </FieldContent>
          <Select
            value={step.on_failure ?? "__stop__"}
            onValueChange={(value) => onUpdate({ on_failure: !value || value === "__stop__" ? undefined : value })}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="选择失败处理方式" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__stop__">— 默认：立即停止整个 Workflow —</SelectItem>
              <SelectItem value="continue">Continue：忽略错误并继续</SelectItem>
              {otherStepIds.map((stepId) => (
                <SelectItem key={`fail-${stepId}`} value={stepId}>
                  跳至：{getStepName(stepId)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldContent>
            <FieldLabel>依赖关系 (depends_on)</FieldLabel>
            <FieldDescription>选中的标签表示当前节点依赖于它，也会同步生成对应的可视化连线。</FieldDescription>
          </FieldContent>
          <ToggleGroup
            multiple
            variant="outline"
            value={step.depends_on}
            onValueChange={(values) => onUpdate({ depends_on: values })}
            className="flex w-full flex-wrap gap-2"
          >
            {dependencyOptions.map((stepId) => (
              <ToggleGroupItem key={`dep-${stepId}`} value={stepId} className="rounded-lg">
                {getStepName(stepId)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
      </FieldGroup>
    </div>
  );
}
