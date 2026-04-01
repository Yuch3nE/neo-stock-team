"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useAgents } from "@/hooks/use-agents";
import type { DepartmentCreate, DepartmentResponse } from "@/types/api";

interface DepartmentFormProps {
  initial?: Partial<DepartmentResponse>;
  onSubmit: (data: DepartmentCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const WORK_MODES = ["sequential", "debate"];

export function DepartmentForm({ initial, onSubmit, loading, submitLabel = "保存" }: DepartmentFormProps) {
  const { data: allAgents } = useAgents();

  const [name, setName] = useState(initial?.name ?? "");
  const [workMode, setWorkMode] = useState(initial?.work_mode ?? "sequential");
  const [objective, setObjective] = useState(initial?.objective ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(initial?.member_agent_ids ?? []);
  const [managerId, setManagerId] = useState<string>(initial?.manager_agent_id ?? "");
  const [judgeId, setJudgeId] = useState<string>(initial?.judge_agent_id ?? "");
  const [debateRounds, setDebateRounds] = useState<string>(initial?.debate_rounds?.toString() ?? "3");

  function toggleMember(id: string) {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await onSubmit({
      name,
      work_mode: workMode,
      objective: objective || undefined,
      member_agent_ids: memberIds,
      manager_agent_id: managerId || undefined,
      judge_agent_id: judgeId || undefined,
      debate_rounds: workMode === "debate" ? parseInt(debateRounds) : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="max-w-2xl space-y-6">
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
            <Label>工作模式</Label>
            <div className="flex gap-3">
              {WORK_MODES.map((mode) => (
                <label key={mode} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="radio"
                    value={mode}
                    checked={workMode === mode}
                    onChange={(e) => setWorkMode(e.target.value)}
                    className="accent-primary"
                  />
                  <span className="text-sm capitalize">{mode}</span>
                </label>
              ))}
            </div>
          </div>
          {workMode === "debate" && (
            <div className="space-y-1.5">
              <Label htmlFor="rounds">辩论轮数</Label>
              <Input
                id="rounds"
                type="number"
                min={1}
                max={10}
                value={debateRounds}
                onChange={(e) => setDebateRounds(e.target.value)}
                className="w-24"
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="objective">目标描述</Label>
            <Textarea
              id="objective"
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              rows={3}
              placeholder="描述该部门的工作目标…"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">成员 Agent</CardTitle>
        </CardHeader>
        <CardContent>
          {!allAgents?.length ? (
            <p className="text-sm text-muted-foreground">暂无可用 Agent</p>
          ) : (
            <div className="max-h-48 space-y-2 overflow-y-auto">
              {allAgents.map((agent) => (
                <label key={agent.id} className="flex cursor-pointer items-center gap-3 py-1">
                  <Checkbox checked={memberIds.includes(agent.id)} onCheckedChange={() => toggleMember(agent.id)} />
                  <span className="text-sm font-medium">{agent.name}</span>
                  {agent.role_description && (
                    <span className="truncate text-xs text-muted-foreground">{agent.role_description}</span>
                  )}
                </label>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">角色指派</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label>Manager Agent</Label>
            <select
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
              value={managerId}
              onChange={(e) => setManagerId(e.target.value)}
            >
              <option value="">— 不指定 —</option>
              {allAgents?.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          {workMode === "debate" && (
            <div className="space-y-1.5">
              <Label>Judge Agent</Label>
              <select
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
                value={judgeId}
                onChange={(e) => setJudgeId(e.target.value)}
              >
                <option value="">— 不指定 —</option>
                {allAgents?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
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
