import { RunHistoryList } from "@/components/runs/run-history-list";

export default function RunsPage() {
  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">运行历史</h1>
        <p className="mt-1 text-sm text-muted-foreground">查看每次任务执行的输入、过程和结果。</p>
      </div>
      <RunHistoryList />
    </div>
  );
}
