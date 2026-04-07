"use client";

import { CheckCircle2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useDryRunImport, useImportConfig } from "@/hooks/use-config-io";
import type { DryRunResult, ImportResult } from "@/hooks/use-config-io";
import { cn } from "@/lib/utils";

type Step = "idle" | "preview" | "done";

export function ConfigImportDialog() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<DryRunResult | null>(null);
  const [importResult, setImportResult] = useState<ImportResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const dryRun = useDryRunImport();
  const doImport = useImportConfig();

  function reset() {
    setStep("idle");
    setFile(null);
    setPreview(null);
    setImportResult(null);
    setDragActive(false);
    dryRun.reset();
    doImport.reset();
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  async function processFile(picked: File) {
    setFile(picked);
    try {
      const result = await dryRun.mutateAsync(picked);
      setPreview(result);
      setStep("preview");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "配置校验失败");
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    if (!picked) return;
    // reset input so same file can be re-selected
    e.target.value = "";
    await processFile(picked);
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(true);
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  }

  async function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const picked = e.dataTransfer.files?.[0];
    if (!picked) return;
    await processFile(picked);
  }

  async function handleConfirm() {
    if (!file) return;
    try {
      const result = await doImport.mutateAsync(file);
      setImportResult(result);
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
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed py-10 transition-colors",
                dragActive
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-border/70 bg-muted/20 hover:border-primary/50 hover:bg-muted/40",
              )}
              onClick={() => inputRef.current?.click()}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <Upload className={cn("h-8 w-8 transition-colors", dragActive ? "text-primary" : "text-muted-foreground")} />
              <span className="text-sm font-medium">点击选择 .yaml 文件</span>
              <span className={cn("text-xs transition-colors", dragActive ? "text-primary/80" : "text-muted-foreground")}>
                {dragActive ? "松开以上传" : "或将文件拖拽到此处"}
              </span>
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
              {preview.workflow && <li className="text-foreground">✓ Workflow（将新建）</li>}
            </ul>
            <p className="text-xs text-muted-foreground">
              已存在的资源（按 id 匹配）将被更新；Workflow 始终新建。
            </p>
          </div>
        )}

        {step === "done" && importResult && (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-green-600 dark:bg-green-900/30">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="font-medium">导入成功</p>
            <ul className="w-full space-y-1 rounded-lg border bg-muted/20 p-3 text-sm">
              <DoneRow label="Agent" items={importResult.agents} />
              <DoneRow label="Department" items={importResult.departments} />
              <DoneRow label="Collector" items={importResult.collectors} />
              <DoneRow label="MCP 服务器" items={importResult.mcp_servers} />
              <DoneRow label="API 工具" items={importResult.api_tools} />
              {importResult.workflow && (
                <li className="text-foreground">
                  Workflow：<ActionBadge action={importResult.workflow.action} />
                </li>
              )}
            </ul>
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

function DoneRow({ label, items }: { label: string; items: { id: string; action: string }[] }) {
  if (!items.length) return null;
  const created = items.filter((i) => i.action === "created").length;
  const updated = items.filter((i) => i.action === "updated").length;
  return (
    <li className="text-foreground">
      {label}：
      {created > 0 && <span className="mr-1 text-green-600 dark:text-green-400">+{created} 新建</span>}
      {updated > 0 && <span className="text-blue-600 dark:text-blue-400">↻{updated} 更新</span>}
    </li>
  );
}

function ActionBadge({ action }: { action: string }) {
  if (action === "created") return <span className="text-green-600 dark:text-green-400">新建</span>;
  if (action === "updated") return <span className="text-blue-600 dark:text-blue-400">更新</span>;
  return <span className="text-muted-foreground">{action}</span>;
}
