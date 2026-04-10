"use client";

import { Users } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useAgents } from "@/hooks/use-agents";
import type { DepartmentCreate, DepartmentResponse } from "@/types/api";

interface DepartmentFormProps {
  initial?: Partial<DepartmentResponse>;
  onSubmit: (data: DepartmentCreate) => Promise<void>;
  loading?: boolean;
  submitLabel?: string;
}

const WORK_MODES = ["sequential", "debate"] as const;
const WORK_MODE_LABELS: Record<string, string> = {
  sequential: "顺序协作",
  debate: "辩论模式",
};

export function DepartmentForm({ initial, onSubmit, loading, submitLabel = "保存" }: DepartmentFormProps) {
  const { data: allAgents } = useAgents();

  const [name, setName] = useState(initial?.name ?? "");
  const [workMode, setWorkMode] = useState<(typeof WORK_MODES)[number]>(initial?.work_mode === "debate" ? "debate" : "sequential");
  const [objective, setObjective] = useState(initial?.objective ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(initial?.member_agent_ids ?? []);
  const [managerId, setManagerId] = useState<string>(initial?.manager_agent_id ?? "");
  const [judgeId, setJudgeId] = useState<string>(initial?.judge_agent_id ?? "");
  const [debateRounds, setDebateRounds] = useState<string>(initial?.debate_rounds?.toString() ?? "3");
  const [memberSearch, setMemberSearch] = useState("");

  const filteredAgents = allAgents?.filter((agent) => {
    if (!memberSearch) return true;
    const q = memberSearch.toLowerCase();
    return agent.name.toLowerCase().includes(q) || (agent.role_description ?? "").toLowerCase().includes(q);
  });

  function toggleMember(id: string) {
    setMemberIds((prev) => (prev.includes(id) ? prev.filter((memberId) => memberId !== id) : [...prev, id]));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    await onSubmit({
      name,
      work_mode: workMode,
      objective: objective || undefined,
      member_agent_ids: memberIds,
      manager_agent_id: managerId || undefined,
      judge_agent_id: judgeId || undefined,
      debate_rounds: workMode === "debate" ? parseInt(debateRounds, 10) : undefined,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-w-3xl flex-col gap-6">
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
              <FieldContent>
                <FieldLabel>工作模式</FieldLabel>
                <FieldDescription>顺序模式适合串行协作，辩论模式会启用裁判与轮次控制。</FieldDescription>
              </FieldContent>
              <ToggleGroup
                variant="outline"
                value={[workMode]}
                onValueChange={(values) => setWorkMode((values[0] as (typeof WORK_MODES)[number]) ?? "sequential")}
              >
                {WORK_MODES.map((mode) => (
                  <ToggleGroupItem key={mode} value={mode} aria-label={WORK_MODE_LABELS[mode]}>
                    <span>{WORK_MODE_LABELS[mode]}</span>
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>

            {workMode === "debate" ? (
              <Field>
                <FieldLabel htmlFor="rounds">辩论轮数</FieldLabel>
                <Input
                  id="rounds"
                  type="number"
                  min={1}
                  max={10}
                  value={debateRounds}
                  onChange={(event) => setDebateRounds(event.target.value)}
                  className="w-24"
                />
              </Field>
            ) : null}

            <Field>
              <FieldLabel htmlFor="objective">目标描述</FieldLabel>
              <Textarea
                id="objective"
                value={objective}
                onChange={(event) => setObjective(event.target.value)}
                rows={3}
                placeholder="描述协作小组的工作目标…"
              />
            </Field>
          </FieldGroup>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">成员助手</CardTitle>
        </CardHeader>
        <CardContent>
          {!allAgents?.length ? (
            <Empty className="border border-dashed border-border/70 bg-muted/20">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Users className="size-4" />
                </EmptyMedia>
                <EmptyTitle>暂无可用助手</EmptyTitle>
                <EmptyDescription>先创建助手，再把它们编入协作小组。</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="flex flex-col gap-2">
              <Input
                placeholder="搜索助手名称或描述…"
                value={memberSearch}
                onChange={(event) => setMemberSearch(event.target.value)}
              />
              <div className="flex max-h-48 flex-col gap-2 overflow-y-auto">
                {filteredAgents?.map((agent) => (
                  <Field key={agent.id} orientation="horizontal" className="rounded-lg border border-border/60 px-3 py-2">
                    <Checkbox checked={memberIds.includes(agent.id)} onCheckedChange={() => toggleMember(agent.id)} />
                    <FieldContent>
                      <FieldLabel>{agent.name}</FieldLabel>
                      {agent.role_description ? <FieldDescription>{agent.role_description}</FieldDescription> : null}
                    </FieldContent>
                  </Field>
                ))}
                {filteredAgents?.length === 0 ? (
                  <p className="py-4 text-center text-sm text-muted-foreground">无匹配结果</p>
                ) : null}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">角色指派</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <Field>
              <FieldLabel>管理者助手</FieldLabel>
              <Select value={managerId || "__none__"} onValueChange={(value) => setManagerId(!value || value === "__none__" ? "" : value)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="不指定">
                    {managerId
                      ? (allAgents?.find((a) => a.id === managerId)?.name ?? "加载中…")
                      : "— 不指定 —"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— 不指定 —</SelectItem>
                  {allAgents?.map((agent) => (
                    <SelectItem key={agent.id} value={agent.id}>
                      {agent.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            {workMode === "debate" ? (
              <Field>
                <FieldLabel>裁判助手</FieldLabel>
                <Select value={judgeId || "__none__"} onValueChange={(value) => setJudgeId(!value || value === "__none__" ? "" : value)}>
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="不指定">
                      {judgeId
                        ? (allAgents?.find((a) => a.id === judgeId)?.name ?? "加载中…")
                        : "— 不指定 —"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">— 不指定 —</SelectItem>
                    {allAgents?.map((agent) => (
                      <SelectItem key={agent.id} value={agent.id}>
                        {agent.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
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
