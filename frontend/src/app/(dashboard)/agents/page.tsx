import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgentList } from "@/components/agents/agent-list";

export default function AgentsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">助手</h1>
          <p className="mt-1 text-sm text-muted-foreground">设置不同角色的回答方式、提示词和可用能力。</p>
        </div>
        <Link href="/agents/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            新建助手
          </Button>
        </Link>
      </div>
      <AgentList />
    </div>
  );
}
