"use client";

import { Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useDryRunImport, useImportConfig } from "@/hooks/use-config-io";
import type { DryRunResult } from "@/hooks/use-config-io";

type Step = "idle" | "preview" | "done";

export function ConfigImportDialog() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<DryRunResult | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const dryRun = useDryRunImport();
  const doImport = useImportConfig();

  function reset() {
    setStep("idle");
    setFile(null);
    setPreview(null);
    dryRun.reset();
    doImport.reset();
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    try {
      const result = await dryRun.mutateAsync(picked);
      setPreview(result);
      setStep("preview");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "配置校验失败");
    }
  }

  async function handleConfirm() {
    if (!file) return;
    try {
      await doImport.mutateAsync(file);
      setStep("done");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "导入失败");
    }
  }

  const isLoading = dryRun.isPending || doImport.isPending;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant="outline" />}>
        <Upload className="mr-2 h-4 w-4" />
        导入配置
      </DialogTrigger>

      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>导入 YAML 配置</DialogTitle>
        </DialogHeader>

        {step === "idle" && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              选择一个 YAML 配置文件，系统会先预检内容，确认后再执行导入。
            </p>
            <div
              className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-border/70 bg-muted/20 py-10 transition-colors hover:border-primary/50 hover:bg-muted/40"
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-8 w-8 text-muted-foreground" />
              <span className="text-sm font-medium">点击选择 .yaml 文件</span>
              <span className="text-xs text-muted-foreground">或将文件拖拽到此处</span>
            </div>
            <input ref={inputRef} type="file" accept=".yaml,.yml" className="hidden" onChange={handleFileChange} />
            {isLoading && <p className="text-center text-sm text-muted-foreground">正在校验配置…</p>}
          </div>
        )}

        {step === "preview" && preview && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">
              文件 <span className="font-medium text-foreground">{file?.name}</span> 校验通过，以下资源将被导入：
            </p>
            <ul className="space-y-1.5 rounded-lg border bg-muted/20 p-3 text-sm">
              <PreviewRow label="Agent" count={preview.agents} />
              <PreviewRow label="Department" count={preview.departments} />
              <PreviewRow label="Collector" count={preview.collectors} />
              <PreviewRow label="MCP 服务器" count={preview.mcp_servers} />
              <PreviewRow label="API 工具" count={preview.api_tools} />
              {preview.workflow && <li className="text-foreground">✓ Workflow（新建）</li>}
            </ul>
            <p className="text-xs text-muted-foreground">
              已存在的资源（按 id 匹配）将被更新；Workflow 始终新建。
            </p>
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600 dark:bg-green-900/30">
              <Upload className="h-5 w-5" />
            </div>
            <p className="font-medium">导入成功</p>
            <p className="text-sm text-muted-foreground">所有资源已写入，可在对应模块中查看。</p>
          </div>
        )}

        <DialogFooter>
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={reset} disabled={isLoading}>
                重新选择
              </Button>
              <Button onClick={handleConfirm} disabled={isLoading}>
                {isLoading ? "导入中…" : "确认导入"}
              </Button>
            </>
          )}
          {step === "done" && (
            <Button onClick={() => handleOpenChange(false)}>完成</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewRow({ label, count }: { label: string; count: number }) {
  if (!count) return null;
  return (
    <li className="text-foreground">
      {label}：<span className="font-medium">{count}</span> 个
    </li>
  );
}
