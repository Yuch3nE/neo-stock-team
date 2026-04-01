import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgentList } from "@/components/agents/agent-list";

export default function AgentsPage() {
  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold">Agent 管理</h1>
        <Link href="/agents/new">
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            创建 Agent
          </Button>
        </Link>
      </div>
      <AgentList />
    </div>
  );
}
