import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgentList } from "@/components/agents/agent-list";

export default function AgentsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Agent 管理</h1>
        <Link href="/agents/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            创建 Agent
          </Button>
        </Link>
      </div>
      <AgentList />
    </div>
  );
}
