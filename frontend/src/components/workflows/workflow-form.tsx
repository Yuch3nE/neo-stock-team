"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StepEditor } from "./step-editor";
import { DagPreview } from "./dag-preview";
import type { StepConfig, WorkflowCreate, WorkflowResponse } from "@/types/api";

interface WorkflowFormProps {
  initial?: Partial<WorkflowResponse>;
  onSubmit: (data: WorkflowCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

export function WorkflowForm({ initial, onSubmit, loading, submitLabel = "保存" }: WorkflowFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [steps, setSteps] = useState<StepConfig[]>(initial?.steps ?? []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onSubmit({
      name,
      description: description || undefined,
      steps,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl space-y-6">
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
        <CardHeader>
          <CardTitle className="text-base">Steps 配置</CardTitle>
        </CardHeader>
        <CardContent>
          <StepEditor steps={steps} onChange={setSteps} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">DAG 预览</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="h-[420px] rounded-md border bg-slate-50/50 dark:bg-slate-900/50">
            <DagPreview steps={steps} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => history.back()}>
          取消
        </Button>
        <Button type="submit" disabled={loading}>
          {loading ? "保存中…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
