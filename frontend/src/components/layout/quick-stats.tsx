"use client";

import { Bot, Building2, GitFork, Activity } from "lucide-react";
import { useAgents } from "@/hooks/use-agents";
import { useDepartments } from "@/hooks/use-departments";
import { useWorkflows } from "@/hooks/use-workflows";
import { useRuns } from "@/hooks/use-runs";

const statConfig = [
  { label: "Agent", icon: Bot, key: "agents" as const },
  { label: "Department", icon: Building2, key: "departments" as const },
  { label: "Workflow", icon: GitFork, key: "workflows" as const },
  { label: "运行记录", icon: Activity, key: "runs" as const },
];

export function QuickStats() {
  const { data: agents } = useAgents();
  const { data: departments } = useDepartments();
  const { data: workflows } = useWorkflows();
  const { data: runs } = useRuns();

  const counts = {
    agents: agents?.length ?? "—",
    departments: departments?.length ?? "—",
    workflows: workflows?.length ?? "—",
    runs: runs?.length ?? "—",
  };

  return (
    <div className="mb-8 grid max-w-2xl grid-cols-4 gap-3">
      {statConfig.map(({ label, icon: Icon, key }) => (
        <div key={key} className="flex flex-col gap-1.5 rounded-lg border bg-card p-4">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Icon className="h-4 w-4" />
            <span className="text-xs">{label}</span>
          </div>
          <span className="text-2xl font-bold tabular-nums">{counts[key]}</span>
        </div>
      ))}
    </div>
  );
}
