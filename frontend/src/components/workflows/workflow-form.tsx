"use client";

import { Plus, Settings2 } from "lucide-react";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCollectors } from "@/hooks/use-collectors";
import { useDepartments } from "@/hooks/use-departments";
import { cn } from "@/lib/utils";
import type { StepConfig, WorkflowCreate, WorkflowResponse } from "@/types/api";

import { DagPreview } from "./dag-preview";
import { StepEditorPanel } from "./step-editor-panel";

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
  const { data: collectors } = useCollectors();
  const { data: departments } = useDepartments();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [collectorId, setCollectorId] = useState(initial?.collector_id ?? "");
  const [reportPrompt, setReportPrompt] = useState(initial?.report_prompt ?? "");
  const [steps, setSteps] = useState<StepConfig[]>(() => {
    if (!initial?.steps) return [];
    return initial.steps.map((step) => {
      const dependsOn = [...step.depends_on];
      const isRoot = step.depends_on.length === 0;
      const isLeaf = !initial.steps!.some((otherStep) => otherStep.depends_on.includes(step.id));
      if (isRoot && !dependsOn.includes("__start__")) dependsOn.push("__start__");
      if (isLeaf && !dependsOn.includes("__end__")) dependsOn.push("__end__");
      return { ...step, depends_on: dependsOn };
    });
  });
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const cleanSteps = steps.map((step) => ({
      ...step,
      depends_on: step.depends_on.filter((dependId) => dependId !== "__start__" && dependId !== "__end__"),
    }));

    await onSubmit({
      name,
      description: description || undefined,
      collector_id: collectorId || undefined,
      steps: cleanSteps,
      report_prompt: reportPrompt || undefined,
    });
  }

  function handleAddStep() {
    const nextStep = createNewStep();
    if (selectedStepId && (selectedStepId === "__start__" || steps.some((step) => step.id === selectedStepId))) {
      if (selectedStepId !== "__end__") {
        nextStep.depends_on.push(selectedStepId);
      }
    }
    setSteps([...steps, nextStep]);
    setSelectedStepId(nextStep.id);
  }

  function handlePresetAddStep(departmentId: string) {
    const nextStep: StepConfig = {
      ...createNewStep(),
      department: departmentId,
    };
    if (selectedStepId && (selectedStepId === "__start__" || steps.some((step) => step.id === selectedStepId))) {
      if (selectedStepId !== "__end__") {
        nextStep.depends_on.push(selectedStepId);
      }
    }
    setSteps([...steps, nextStep]);
    setSelectedStepId(nextStep.id);
  }

  function handleUpdateStep(index: number, patch: Partial<StepConfig>) {
    const nextSteps = [...steps];
    nextSteps[index] = { ...nextSteps[index], ...patch };
    setSteps(nextSteps);
  }

  function handleRemoveStep(stepId: string) {
    const nextSteps = steps
      .filter((step) => step.id !== stepId)
      .map((step) => ({
        ...step,
        depends_on: step.depends_on.filter((dependId) => dependId !== stepId),
      }));
    setSteps(nextSteps);
    if (selectedStepId === stepId) {
      setSelectedStepId(null);
    }
  }

  function handleEdgeCreate(source: string, target: string) {
    if (target === "__start__" || source === "__end__" || source === target) {
      return;
    }

    setSteps((prev) =>
      prev.map((step) => {
        if (step.id === target && !step.depends_on.includes(source)) {
          return { ...step, depends_on: [...step.depends_on, source] };
        }
        if (target === "__end__" && step.id === source && !step.depends_on.includes("__end__")) {
          return { ...step, depends_on: [...step.depends_on, "__end__"] };
        }
        if (source === "__start__" && step.id === target && !step.depends_on.includes("__start__")) {
          return { ...step, depends_on: [...step.depends_on, "__start__"] };
        }
        return step;
      })
    );
  }

  const selectedStepIndex = steps.findIndex((step) => step.id === selectedStepId);
  const selectedStep = selectedStepIndex >= 0 ? steps[selectedStepIndex] : null;

  return (
    <form onSubmit={handleSubmit} className="flex w-full flex-col items-start gap-6 lg:flex-row">
      <div className="flex w-full min-w-0 flex-1 flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">基本信息</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="name">名称 *</FieldLabel>
                <Input id="name" value={name} onChange={(event) => setName(event.target.value)} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="desc">描述</FieldLabel>
                <Textarea
                  id="desc"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  rows={2}
                  placeholder="可选，描述流程的用途…"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="report-prompt">报告归纳 Prompt</FieldLabel>
                <Textarea
                  id="report-prompt"
                  value={reportPrompt}
                  onChange={(event) => setReportPrompt(event.target.value)}
                  rows={5}
                  placeholder="可选，自定义最终报告的生成 Prompt（System Message）。留空则使用系统内置报告模板。"
                  className="font-mono text-xs"
                />
              </Field>
              <Field>
                <FieldLabel>挂载采集器</FieldLabel>
                <Select value={collectorId || "__none__"} onValueChange={(value) => setCollectorId(!value || value === "__none__" ? "" : value)}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="选择采集器">
                      {collectorId
                        ? (collectors?.find((c) => c.id === collectorId)?.name ?? "加载中…")
                        : "— 不挂载采集器 —"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— 不挂载采集器 —</SelectItem>
                    {collectors?.map((collector) => (
                      <SelectItem key={collector.id} value={collector.id}>
                        {collector.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-3">
            <CardTitle className="text-base">编排预览 (DAG)</CardTitle>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span className="hidden text-xs text-muted-foreground sm:inline-block">可在画布中长按小圆点拖拽连线</span>
              <DropdownMenu>
                <DropdownMenuTrigger className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "gap-1.5")}>
                  <Settings2 className="h-4 w-4" />
                  根据部门预设
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[180px]">
                  {departments?.length ? (
                    departments.map((department) => (
                      <DropdownMenuItem
                        key={department.id}
                        onClick={() => handlePresetAddStep(department.id)}
                        disabled={steps.some((step) => step.department === department.id)}
                      >
                        {department.name}
                      </DropdownMenuItem>
                    ))
                  ) : (
                    <DropdownMenuItem disabled>加载中或无协作小组…</DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type="button" size="sm" onClick={handleAddStep}>
                <Plus className="h-4 w-4" />
                空节点
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[500px] overflow-hidden rounded-lg border bg-muted/30">
              <DagPreview
                steps={steps}
                collectorAttached={Boolean(collectorId)}
                onNodeClick={(id) => setSelectedStepId(id === selectedStepId ? null : id)}
                onEdgeCreate={handleEdgeCreate}
                selectedStepId={selectedStepId}
              />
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

      <div className="sticky top-6 w-full shrink-0 lg:w-[380px]">
        <Card className="h-[calc(100vh-100px)] overflow-y-auto">
          <CardHeader className="sticky top-0 z-10 border-b bg-card">
            <CardTitle className="text-base">节点配置</CardTitle>
            <p className="mt-1 text-xs text-muted-foreground">在左侧图表中点击节点进行配置</p>
          </CardHeader>
          <CardContent className="pt-4">
            {!selectedStep ? (
              <Empty className="min-h-[240px] border border-dashed border-border/70 bg-muted/20">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Settings2 className="size-4" />
                  </EmptyMedia>
                  <EmptyTitle>尚未选择节点</EmptyTitle>
                  <EmptyDescription>点击左侧任意节点后，这里会展示对应的配置项。</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <StepEditorPanel
                steps={steps}
                stepIndex={selectedStepIndex}
                step={selectedStep}
                onUpdate={(patch) => handleUpdateStep(selectedStepIndex, patch)}
                onRemove={() => handleRemoveStep(selectedStep.id)}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </form>
  );
}
