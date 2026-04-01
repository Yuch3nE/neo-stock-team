import { RunHistoryList } from "@/components/runs/run-history-list";

export default function RunsPage() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">运行历史</h1>
      <RunHistoryList />
    </div>
  );
}
