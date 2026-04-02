"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StepEditorPanel } from "./step-editor-panel"; // we will create this
import { DagPreview } from "./dag-preview";
import { Plus, Settings2 } from "lucide-react";
import type { StepConfig, WorkflowCreate, WorkflowResponse } from "@/types/api";
import { useDepartments } from "@/hooks/use-departments";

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
  const { data: departments } = useDepartments();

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
    if (selectedStepId && (selectedStepId === "__start__" || steps.some(s => s.id === selectedStepId))) {
      if (selectedStepId !== "__end__") { // __end__ 不能作为新节点的基础依赖
        newStep.depends_on.push(selectedStepId);
      }
    }
    setSteps([...steps, newStep]);
    setSelectedStepId(newStep.id);
  }

  function handlePresetAddStep(deptId: string, deptName: string) {
    const count = steps.filter(s => s.department === deptId).length + 1;
    const newStep = {
      ...createNewStep(),
      name: `${deptName}环节 ${count}`,
      department: deptId,
    };
    if (selectedStepId && (selectedStepId === "__start__" || steps.some(s => s.id === selectedStepId))) {
      if (selectedStepId !== "__end__") {
        newStep.depends_on.push(selectedStepId);
      }
    }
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

  function handleEdgeCreate(source: string, target: string) {
    if (target === "__start__" || source === "__end__") return;
    if (source === target) return;

    setSteps((prev) => {
      return prev.map((s) => {
        // source -> target means target depends on source
        if (s.id === target) {
          if (!s.depends_on.includes(source)) {
            return { ...s, depends_on: [...s.depends_on, source] };
          }
        }
        // if target is __end__, the source should have __end__ in its depends_on
        if (target === "__end__" && s.id === source) {
          if (!s.depends_on.includes("__end__")) {
            return { ...s, depends_on: [...s.depends_on, "__end__"] };
          }
        }
        // __start__ -> target means target depends on __start__
        if (source === "__start__" && s.id === target) {
          if (!s.depends_on.includes("__start__")) {
            return { ...s, depends_on: [...s.depends_on, "__start__"] };
          }
        }
        return s;
      });
    });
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
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground mr-2 hidden sm:inline-block">
                ✨ Tip: 可在画布中长按小圆点拖拽连线
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 bg-secondary text-secondary-foreground hover:bg-secondary/80 h-8 px-3">
                  <Settings2 className="h-4 w-4 mr-1" />
                  根据部门预设
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[180px]">
                  {departments?.length ? (
                    departments.map((dept) => (
                      <DropdownMenuItem
                        key={dept.id}
                        onClick={() => handlePresetAddStep(dept.id, dept.name)}
                        disabled={steps.some(s => s.department === dept.id)}
                      >
                        {dept.name}
                      </DropdownMenuItem>
                    ))
                  ) : (
                    <DropdownMenuItem disabled>加载中或无部门…</DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button type="button" size="sm" onClick={handleAddStep}>
                <Plus className="h-4 w-4 mr-1" />
                空节点
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[500px] rounded-md border bg-slate-50/50 dark:bg-slate-900/50 overflow-hidden">
              <DagPreview 
                 steps={steps} 
                 onNodeClick={(id) => setSelectedStepId(id === selectedStepId ? null : id)} 
                 onEdgeCreate={handleEdgeCreate}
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
