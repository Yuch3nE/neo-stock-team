"use client";

import { use, useEffect } from "react";
import type { LLMConfigCreate } from "@/types/api";
import { useRouter } from "next/navigation";
import { ModelForm } from "@/components/models/model-form";
import { useLLMConfig, useUpdateLLMConfig } from "@/hooks/use-llm-configs";
import { toast } from "sonner";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

interface PageProps {
  params: Promise<{ id: string }>;
}

export default function EditModelPage({ params }: PageProps) {
  const { id } = use(params);
  const router = useRouter();
  
  const { data: initialData, isLoading, error } = useLLMConfig(id);
  const updateModel = useUpdateLLMConfig(id);

  useEffect(() => {
    if (error) {
      toast.error(error.message || "加载模型配置失败");
      router.replace("/models");
    }
  }, [error, router]);

  async function handleSubmit(data: LLMConfigCreate) {
    try {
      await updateModel.mutateAsync(data);
      toast.success("更新模型配置成功");
      router.push("/models");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "更新失败");
    }
  }

  if (isLoading) {
    return <div className="p-8 text-muted-foreground animate-pulse">加载中...</div>;
  }

  if (!initialData) return null;

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center gap-4">
        <Link href="/models">
          <Button variant="outline" size="icon">
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">编辑 Model 配置</h1>
      </div>
      <ModelForm 
        initial={initialData} 
        onSubmit={handleSubmit} 
        loading={updateModel.isPending} 
        submitLabel="保存更新" 
      />
    </div>
  );
}
