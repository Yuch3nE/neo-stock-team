"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { APIToolForm } from "@/components/api-tools/api-tool-form";
import { Button } from "@/components/ui/button";
import { useCreateAPITool } from "@/hooks/use-api-tools";
import type { APIToolCreate, APIToolUpdate } from "@/types/api";

export default function NewAPIToolPage() {
  const router = useRouter();
  const createTool = useCreateAPITool();

  async function handleSubmit(data: APIToolCreate | APIToolUpdate) {
    try {
      await createTool.mutateAsync(data as APIToolCreate);
      toast.success("创建 API 工具成功");
      router.push("/api-tools");
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "创建失败");
    }
  }

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center gap-4">
        <Link href="/api-tools">
          <Button variant="outline" size="icon" title="返回">
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">新建 API 工具</h1>
      </div>
      <APIToolForm onSubmit={handleSubmit} loading={createTool.isPending} submitLabel="创建工具" />
    </div>
  );
}
