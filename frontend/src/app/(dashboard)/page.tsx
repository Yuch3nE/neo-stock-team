import Link from "next/link";
import { Plus, Bot, Building2, GitFork, History } from "lucide-react";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { QuickStats } from "@/components/layout/quick-stats";

const quickLinks = [
  { href: "/agents/new", label: "创建 Agent", desc: "配置 LLM 模型和工具", icon: Bot },
  { href: "/departments/new", label: "组建 Department", desc: "选择工作模式和成员", icon: Building2 },
  { href: "/workflows/new", label: "构建 Workflow", desc: "设计 DAG 执行流程", icon: GitFork },
  { href: "/runs", label: "查看运行历史", desc: "查看运行记录和结果", icon: History },
];

export default function HomePage() {
  return (
    <div className="p-8">
      <h1 className="mb-1 text-3xl font-bold">Neo Stock Team</h1>
      <p className="mb-6 text-muted-foreground">AI 多智能体协作平台</p>

      <QuickStats />

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted-foreground">快速操作</h2>
      </div>
      <div className="grid max-w-2xl grid-cols-2 gap-4">
        {quickLinks.map(({ href, label, desc, icon: Icon }) => (
          <Link key={href} href={href}>
            <Card className="h-full cursor-pointer transition-colors hover:border-primary/50">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <Icon className="h-6 w-6 text-primary" />
                  <div>
                    <CardTitle className="text-base">{label}</CardTitle>
                    <CardDescription className="text-xs">{desc}</CardDescription>
                  </div>
                </div>
              </CardHeader>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
