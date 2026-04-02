"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StepEditorPanel } from "./step-editor-panel"; // we will create this
import { DagPreview } from "./dag-preview";
import { Plus } from "lucide-react";
import type { StepConfig, WorkflowCreate, WorkflowResponse } from "@/types/api";

interface WorkflowFormProps {
  initial?: Partial<WorkflowResponse>;
  onSubmit: (data: WorkflowCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

function createNewStep(): StepConfig {
  return {
    id: `step_${Date.now()}`,
    depends_on: [],
  };
}

export function WorkflowForm({ initial, onSubmit, loading, submitLabel = "保存" }: WorkflowFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");

  // 如果是从服务端加载的老步骤，我们为了视觉连贯性自动为根和叶子重新绑定 __start__ / __end__
  // 这样保证了保存后的结构在读取时视觉不丢失，同时满足新添加步骤默认独立的诉求。
  const [steps, setSteps] = useState<StepConfig[]>(() => {
    if (!initial?.steps) return [];
    return initial.steps.map((s) => {
      const depends_on = [...s.depends_on];
      const isRoot = s.depends_on.length === 0;
      const isLeaf = !initial.steps!.some((o) => o.depends_on.includes(s.id));
      if (isRoot && !depends_on.includes("__start__")) depends_on.push("__start__");
      if (isLeaf && !depends_on.includes("__end__")) depends_on.push("__end__");
      return { ...s, depends_on };
    });
  });
  
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // 提交前清理特殊的保留依赖项 __start__ 和 __end__
    const cleanSteps = steps.map((s) => ({
      ...s,
      depends_on: s.depends_on.filter((d) => d !== "__start__" && d !== "__end__"),
    }));

    await onSubmit({
      name,
      description: description || undefined,
      steps: cleanSteps,
    });
  }

  function handleAddStep() {
    const newStep = createNewStep();
    setSteps([...steps, newStep]);
    setSelectedStepId(newStep.id);
  }

  function handleUpdateStep(idx: number, patch: Partial<StepConfig>) {
    const newSteps = [...steps];
    newSteps[idx] = { ...newSteps[idx], ...patch };
    setSteps(newSteps);
  }

  function handleRemoveStep(stepId: string) {
    const newSteps = steps
      .filter((s) => s.id !== stepId)
      .map((s) => ({
        ...s,
        depends_on: s.depends_on.filter((d) => d !== stepId),
      }));
    setSteps(newSteps);
    if (selectedStepId === stepId) {
      setSelectedStepId(null);
    }
  }

  const selectedStepIdx = steps.findIndex((s) => s.id === selectedStepId);
  const selectedStep = selectedStepIdx >= 0 ? steps[selectedStepIdx] : null;

  return (
    <form onSubmit={handleSubmit} className="flex flex-col lg:flex-row gap-6 items-start w-full">
      {/* 左侧区域 */}
      <div className="flex-1 space-y-6 w-full min-w-0">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">基本信息</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="name">名称 *</Label>
              <Input id="name" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="desc">描述</Label>
              <Textarea
                id="desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                placeholder="可选，描述 Workflow 的用途…"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-base">编排预览 (DAG)</CardTitle>
            <Button type="button" size="sm" onClick={handleAddStep}>
              <Plus className="h-4 w-4 mr-1" />
              添加 Step
            </Button>
          </CardHeader>
          <CardContent>
            <div className="h-[500px] rounded-md border bg-slate-50/50 dark:bg-slate-900/50 overflow-hidden">
              <DagPreview 
                 steps={steps} 
                 onNodeClick={(id) => setSelectedStepId(id === selectedStepId ? null : id)} 
                 selectedStepId={selectedStepId} />
            </div>
          </CardContent>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" disabled={loading} className="w-32">
            {loading ? "保存中…" : submitLabel}
          </Button>
          <Button type="button" variant="outline" onClick={() => history.back()} className="w-24">
            返回
          </Button>
        </div>
      </div>

      {/* 右侧区域 (Step配置) */}
      <div className="w-full lg:w-[380px] shrink-0 sticky top-6">
        <Card className="h-[calc(100vh-100px)] overflow-y-auto">
          <CardHeader className="border-b sticky top-0 bg-card z-10">
            <CardTitle className="text-base">Node 配置</CardTitle>
            <p className="text-xs text-muted-foreground mt-1">在左侧图表中点击节点进行配置</p>
          </CardHeader>
          <CardContent className="pt-4">
            {!selectedStep ? (
              <div className="text-sm text-muted-foreground text-center py-10">
                尚未选择 Step
              </div>
            ) : (
              <StepEditorPanel
                steps={steps}
                stepIndex={selectedStepIdx}
                step={selectedStep}
                onUpdate={(patch) => handleUpdateStep(selectedStepIdx, patch)}
                onRemove={() => handleRemoveStep(selectedStep.id)}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
