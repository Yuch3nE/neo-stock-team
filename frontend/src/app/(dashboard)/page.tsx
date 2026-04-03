import { QuickStats } from "@/components/layout/quick-stats";
import { RunHistoryList } from "@/components/runs/run-history-list";

export default function DashboardPage() {
  return (
    <div className="space-y-8 p-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">总览</h1>
        <p className="mt-2 text-muted-foreground">快速查看平台概况、关键资源和最近运行动态。</p>
      </div>

      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">关键资源</h2>
          <p className="text-sm text-muted-foreground">当前可用的助手、协作小组、流程和运行记录。</p>
        </div>
        <QuickStats />
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">最近运行</h2>
            <p className="text-sm text-muted-foreground">最近 20 次任务执行记录。</p>
          </div>
        </div>
        <div className="rounded-lg border bg-card">
          <RunHistoryList />
        </div>
      </div>
    </div>
  );
}
