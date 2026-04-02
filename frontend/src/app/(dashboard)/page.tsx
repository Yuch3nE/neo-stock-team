import { QuickStats } from "@/components/layout/quick-stats";
import { RunHistoryList } from "@/components/runs/run-history-list";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function DashboardPage() {
  return (
    <div className="space-y-8 p-8">
      {/* 页面标题 */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Neo Stock Team</h1>
        <p className="mt-2 text-muted-foreground">AI 多智能体协作平台</p>
      </div>

      {/* 平台运行数据统计 */}
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">平台运行数据统计</h2>
          <p className="text-sm text-muted-foreground">Agent、Workflow、运行记录等关键指标</p>
        </div>
        <QuickStats />
      </div>

      {/* 最新运行历史记录 */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">最新运行历史记录</h2>
            <p className="text-sm text-muted-foreground">最近的 20 条 Workflow 执行记录</p>
          </div>
        </div>
        <div className="rounded-lg border bg-card">
          <RunHistoryList />
        </div>
      </div>
    </div>
  );
}