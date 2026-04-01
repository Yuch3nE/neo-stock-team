import { RunHistoryList } from "@/components/runs/run-history-list";

export default function RunsPage() {
  return (
    <div className="p-8">
      <h1 className="mb-6 text-2xl font-bold">运行历史</h1>
      <RunHistoryList />
    </div>
  );
}
