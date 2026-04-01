"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAgents } from "@/hooks/use-agents";
import { useDepartments } from "@/hooks/use-departments";
import type { StepConfig } from "@/types/api";

interface StepEditorProps {
  steps: StepConfig[];
  onChange: (steps: StepConfig[]) => void;
}

function newStep(): StepConfig {
  return {
    id: `step_${Date.now()}`,
    agent: undefined,
    department: undefined,
    depends_on: [],
    on_failure: undefined,
  };
}

export function StepEditor({ steps, onChange }: StepEditorProps) {
  const { data: agents } = useAgents();
  const { data: departments } = useDepartments();
  const [targetTypes, setTargetTypes] = useState<Record<string, "agent" | "department">>(
    Object.fromEntries(steps.map((s) => [s.id, s.department ? "department" : "agent"]))
  );

  function addStep() {
    const step = newStep();
    setTargetTypes((prev) => ({ ...prev, [step.id]: "agent" }));
    onChange([...steps, step]);
  }

  function removeStep(stepId: string) {
    // 清理其他 step 的 depends_on 引用
    onChange(
      steps
        .filter((s) => s.id !== stepId)
        .map((s) => ({
          ...s,
          depends_on: s.depends_on.filter((d) => d !== stepId),
        }))
    );
    setTargetTypes((prev) => {
      const next = { ...prev };
      delete next[stepId];
      return next;
    });
  }

  function updateStep(idx: number, patch: Partial<StepConfig>) {
    const updated = steps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange(updated);
  }

  function setTargetType(stepId: string, type: "agent" | "department") {
    setTargetTypes((prev) => ({ ...prev, [stepId]: type }));
    const idx = steps.findIndex((s) => s.id === stepId);
    if (idx < 0) return;
    const patch: Partial<StepConfig> =
      type === "agent" ? { agent: undefined, department: undefined } : { department: undefined, agent: undefined };
    updateStep(idx, patch);
  }

  return (
    <div className="space-y-3">
      {steps.map((step, idx) => {
        const tType = targetTypes[step.id] ?? "agent";
        const otherStepIds = steps.filter((s) => s.id !== step.id).map((s) => s.id);

        return (
          <div key={step.id} className="space-y-3 rounded-lg border bg-background p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-muted-foreground">Step {idx + 1}</span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-destructive"
                onClick={() => removeStep(step.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Step ID</Label>
                <Input
                  value={step.id}
                  onChange={(e) => updateStep(idx, { id: e.target.value })}
                  className="h-8 text-sm"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">目标类型</Label>
                <select
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                  value={tType}
                  onChange={(e) => setTargetType(step.id, e.target.value as "agent" | "department")}
                >
                  <option value="agent">Agent</option>
                  <option value="department">Department</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">{tType === "agent" ? "Agent" : "Department"}</Label>
                <select
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                  value={tType === "agent" ? (step.agent ?? "") : (step.department ?? "")}
                  onChange={(e) => {
                    const val = e.target.value || undefined;
                    updateStep(idx, tType === "agent" ? { agent: val } : { department: val });
                  }}
                >
                  <option value="">— 选择 —</option>
                  {tType === "agent"
                    ? agents?.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))
                    : departments?.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">失败时（on_failure）</Label>
                <select
                  className="flex h-8 w-full rounded-md border border-input bg-background px-2 py-1 text-sm"
                  value={step.on_failure ?? ""}
                  onChange={(e) => updateStep(idx, { on_failure: e.target.value || undefined })}
                >
                  <option value="">— 默认停止 —</option>
                  <option value="continue">continue</option>
                  {otherStepIds.map((sid) => (
                    <option key={sid} value={sid}>
                      {sid}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">依赖（depends_on）</Label>
              <div className="flex flex-wrap gap-1.5">
                {otherStepIds.map((sid) => (
                  <label key={sid} className="flex cursor-pointer items-center gap-1 text-xs">
                    <input
                      type="checkbox"
                      checked={step.depends_on.includes(sid)}
                      onChange={(e) => {
                        const deps = e.target.checked
                          ? [...step.depends_on, sid]
                          : step.depends_on.filter((d) => d !== sid);
                        updateStep(idx, { depends_on: deps });
                      }}
                      className="accent-primary"
                    />
                    {sid}
                  </label>
                ))}
                {!otherStepIds.length && <span className="text-xs text-muted-foreground">无其他 step</span>}
              </div>
            </div>
          </div>
        );
      })}

      <Button type="button" variant="outline" size="sm" onClick={addStep}>
        <Plus className="mr-1 h-3.5 w-3.5" />
        添加 Step
      </Button>
    </div>
  );
}
