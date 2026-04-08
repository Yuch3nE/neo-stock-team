"use client";

import { use, useEffect } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { APIToolForm } from "@/components/api-tools/api-tool-form";
import { Button } from "@/components/ui/button";
import { useAPITool, useUpdateAPITool } from "@/hooks/use-api-tools";
import { showErrorToast } from "@/lib/utils";
import type { APIToolCreate, APIToolUpdate } from "@/types/api";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function EditAPIToolPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  const { data: initialData, isLoading, error } = useAPITool(id);
  const updateTool = useUpdateAPITool(id);

  useEffect(() => {
    if (error) {
      showErrorToast(error, "加载 API 工具失败");
      router.replace("/api-tools");
    }
  }, [error, router]);

  async function handleSubmit(data: APIToolCreate | APIToolUpdate) {
    try {
      await updateTool.mutateAsync(data as APIToolUpdate);
      toast.success("更新 API 工具成功");
      router.push("/api-tools");
    } catch (error: unknown) {
      showErrorToast(error, "更新失败");
    }
  }

  if (isLoading) {
    return <div className="animate-pulse p-8 text-muted-foreground">加载中...</div>;
  }

  if (!initialData) return null;

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center gap-4">
        <Link href="/api-tools">
          <Button variant="outline" size="icon" title="返回">
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">编辑 API 工具</h1>
      </div>
      <APIToolForm initial={initialData} onSubmit={handleSubmit} loading={updateTool.isPending} submitLabel="保存设置" />
    </div>
  );
}
