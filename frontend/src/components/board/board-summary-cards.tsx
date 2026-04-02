"use client";

import { Activity, Bot, Building2, GitFork } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface BoardSummaryCardsProps {
  workflowCount: number;
  agentCount: number;
  departmentCount: number;
  activeRunCount: number;
}

const statItems = [
  {
    key: "workflow",
    label: "Workflow",
    description: "已配置的自动化编排数量",
    icon: GitFork,
  },
  {
    key: "agent",
    label: "Agent",
    description: "当前可调度的角色与能力单元",
    icon: Bot,
  },
  {
    key: "department",
    label: "Department",
    description: "可复用的协作编排模式",
    icon: Building2,
  },
  {
    key: "activeRun",
    label: "活跃运行",
    description: "最近 20 条记录中的等待中 / 运行中",
    icon: Activity,
  },
] as const;

export function BoardSummaryCards({
  workflowCount,
  agentCount,
  departmentCount,
  activeRunCount,
}: BoardSummaryCardsProps) {
  const counts = {
    workflow: workflowCount,
    agent: agentCount,
    department: departmentCount,
    activeRun: activeRunCount,
  };

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {statItems.map(({ key, label, description, icon: Icon }) => (
        <Card key={key} className="border-border/60 bg-card/95 shadow-sm">
          <CardHeader className="border-b border-border/50 pb-3">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Icon className="h-4 w-4" />
              <CardTitle className="text-sm font-medium">{label}</CardTitle>
            </div>
            <CardDescription className="text-xs">{description}</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="text-3xl font-semibold tracking-tight">{counts[key]}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
