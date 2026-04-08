"use client";

import { useRouter } from "next/navigation";
import type { LLMConfigCreate } from "@/types/api";
import { showErrorToast } from "@/lib/utils";
import { ModelForm } from "@/components/models/model-form";
import { useCreateLLMConfig } from "@/hooks/use-llm-configs";
import { toast } from "sonner";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NewModelPage() {
  const router = useRouter();
  const createModel = useCreateLLMConfig();

  async function handleSubmit(data: LLMConfigCreate) {
    try {
      await createModel.mutateAsync(data);
      toast.success("创建模型配置成功");
      router.push("/models");
    } catch (err: unknown) {
      showErrorToast(err, "创建失败");
    }
  }

  return (
    <div className="p-8">
      <div className="mb-6 flex items-center gap-4">
        <Link href="/models">
          <Button variant="outline" size="icon" title="返回">
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold">新建模型配置</h1>
      </div>
      <ModelForm onSubmit={handleSubmit} loading={createModel.isPending} submitLabel="创建" />
    </div>
  );
}
