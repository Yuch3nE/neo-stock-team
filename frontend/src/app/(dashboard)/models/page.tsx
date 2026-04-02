import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModelList } from "@/components/models/model-list";

export default function ModelsPage() {
  return (
    <div className="p-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">Model 管理</h1>
        <Link href="/models/new">
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            新建 Model
          </Button>
        </Link>
      </div>
      <ModelList />
    </div>
  );
}
