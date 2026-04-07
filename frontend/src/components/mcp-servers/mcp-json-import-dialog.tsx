"use client";

import { CheckCircle2, FileJson, MinusCircle, Upload, XCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useCreateMCPServer, useMCPServers } from "@/hooks/use-mcp-servers";
import { cn } from "@/lib/utils";

// Claude/Cursor MCP JSON 格式
interface MCPJsonServer {
  type?: string;
  url?: string;
  command?: string;
  args?: string[];
  headers?: Record<string, string>;
  env?: Record<string, string>;
}

interface MCPJsonConfig {
  mcpServers: Record<string, MCPJsonServer>;
}

interface ParsedServer {
  id: string; // 来自 json key
  name: string;
  transport_type: "streamable_http" | "sse" | "stdio";
  uri?: string;
  command?: string;
  args?: string[];
  headers?: Record<string, string>;
  env?: Record<string, string>;
  duplicate?: boolean; // 与已有服务器同名
}

interface ImportResultItem {
  name: string;
  status: "created" | "failed" | "skipped";
  error?: string;
}

type Step = "idle" | "preview" | "done";

// "streamablehttp" / "streamable_http" / "sse" / "stdio" 映射到系统使用的格式
function normalizeTransport(type?: string): "streamable_http" | "sse" | "stdio" {
  if (!type) return "streamable_http";
  const t = type.toLowerCase().replace(/[-_]/g, "");
  if (t === "streamablehttp") return "streamable_http";
  if (t === "sse") return "sse";
  if (t === "stdio") return "stdio";
  return "streamable_http";
}

function parseJson(text: string): MCPJsonConfig | null {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === "object" && "mcpServers" in parsed) {
      return parsed as MCPJsonConfig;
    }
    return null;
  } catch {
    return null;
  }
}

function buildParsedServers(config: MCPJsonConfig, existingNames: Set<string>): ParsedServer[] {
  return Object.entries(config.mcpServers).map(([key, server]) => ({
    id: key,
    name: key,
    transport_type: normalizeTransport(server.type),
    uri: server.url,
    command: server.command,
    args: server.args,
    headers: server.headers,
    env: server.env,
    duplicate: existingNames.has(key),
  }));
}

export function MCPJsonImportDialog() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [jsonText, setJsonText] = useState("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedServer[]>([]);
  const [results, setResults] = useState<ImportResultItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: existingServers } = useMCPServers();
  const createServer = useCreateMCPServer();

  const existingNames = new Set((existingServers ?? []).map((s) => s.name));

  function reset() {
    setStep("idle");
    setJsonText("");
    setParseError(null);
    setPreview([]);
    setResults([]);
    setIsDragging(false);
  }

  function applyText(text: string) {
    setJsonText(text);
    if (!text.trim()) {
      setParseError(null);
      setPreview([]);
      return;
    }
    const parsed = parseJson(text);
    if (!parsed) {
      setParseError("JSON 格式不合法或缺少 mcpServers 字段");
      setPreview([]);
    } else {
      setParseError(null);
      setPreview(buildParsedServers(parsed, existingNames));
    }
  }

  function readFile(file: File) {
    if (!file.name.endsWith(".json") && file.type !== "application/json") {
      toast.error("请上传 .json 文件");
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => applyText(e.target?.result as string ?? "");
    reader.readAsText(file);
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) readFile(file);
    e.target.value = "";
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) readFile(file);
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave() {
    setIsDragging(false);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  function handleTextChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    applyText(e.target.value);
  }

  async function handleImport() {
    if (!preview.length) return;
    setStep("done");
    const resultList: ImportResultItem[] = [];
    for (const server of preview) {
      if (server.duplicate) {
        resultList.push({ name: server.name, status: "skipped" });
        continue;
      }
      try {
        await createServer.mutateAsync({
          name: server.name,
          transport_type: server.transport_type,
          uri: server.uri,
          command: server.command,
          args: server.args,
          headers: server.headers,
          env: server.env,
        });
        resultList.push({ name: server.name, status: "created" });
      } catch (err) {
        resultList.push({
          name: server.name,
          status: "failed",
          error: err instanceof Error ? err.message : "导入失败",
        });
      }
    }
    setResults(resultList);
    const failCount = resultList.filter((r) => r.status === "failed").length;
    const okCount = resultList.filter((r) => r.status === "created").length;
    const skipCount = resultList.filter((r) => r.status === "skipped").length;
    const parts: string[] = [];
    if (okCount) parts.push(`${okCount} 个成功`);
    if (skipCount) parts.push(`${skipCount} 个跳过（已存在）`);
    if (failCount) parts.push(`${failCount} 个失败`);
    if (failCount === 0) {
      toast.success(parts.join("，"));
    } else {
      toast.warning(parts.join("，"));
    }
  }

  const isLoading = createServer.isPending;
  const canPreview = preview.length > 0 && !parseError;
  const newCount = preview.filter((s) => !s.duplicate).length;
  const dupCount = preview.filter((s) => s.duplicate).length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant="outline" />}>
        <FileJson className="mr-2 h-4 w-4" />
        JSON 导入
      </DialogTrigger>

      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>从 JSON 导入 MCP 服务器</DialogTitle>
        </DialogHeader>

        {step === "idle" && (
          <div className="flex min-w-0 flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              粘贴 Claude/Cursor 格式的 MCP 配置 JSON，或拖拽 / 选择 <code className="rounded bg-muted px-1 text-xs">.json</code> 文件。
            </p>
            {/* 隐藏 file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={handleFileInput}
            />
            {/* 拖拽 + textarea 区域 */}
            <div
              className={cn(
                "relative min-w-0 rounded-md border transition-colors",
                isDragging ? "border-primary bg-primary/5" : parseError && jsonText.trim() ? "border-destructive" : "border-border/70"
              )}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
            >
              <textarea
                className="h-52 w-full min-w-0 resize-none rounded-md bg-muted/20 p-3 font-mono text-xs outline-none"
                placeholder={'{\n  "mcpServers": {\n    "my-server": {\n      "type": "streamablehttp",\n      "url": "https://..."\n    }\n  }\n}'}
                value={jsonText}
                onChange={handleTextChange}
                spellCheck={false}
              />
              {/* 拖拽遮罩 */}
              {isDragging && (
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-md">
                  <Upload className="h-8 w-8 text-primary" />
                  <span className="text-sm font-medium text-primary">释放以导入 JSON</span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between">
              {parseError && jsonText.trim() ? (
                <p className="text-xs text-destructive">{parseError}</p>
              ) : (
                <span />
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="mr-1 h-3 w-3" />
                选择文件
              </Button>
            </div>
            {canPreview && (
              <div className="rounded-md border bg-muted/20 p-3">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">
                  共 {preview.length} 个服务器：
                  {newCount > 0 && <span className="ml-1 text-green-600">新增 {newCount}</span>}
                  {dupCount > 0 && <span className="ml-1 text-muted-foreground">跳过 {dupCount}（已存在）</span>}
                </p>
                <ul className="space-y-1.5">
                  {preview.map((s) => (
                    <li key={s.id} className={cn("flex flex-col gap-0.5 rounded-md p-1.5", s.duplicate ? "opacity-50" : "bg-muted/30")}>
                      <div className="flex items-center gap-2">
                        <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[11px] text-primary">{s.transport_type}</span>
                        <span className="flex-1 truncate text-xs font-semibold">{s.name}</span>
                        {s.duplicate && <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">已存在</span>}
                      </div>
                      {s.uri && <span className="truncate pl-1 text-[11px] text-muted-foreground">{s.uri}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {step === "done" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">导入完成，结果如下：</p>
            <ul className="space-y-1.5 rounded-md border bg-muted/20 p-3">
              {results.map((r) => (
                <li key={r.name} className="flex items-center gap-2.5">
                  {r.status === "created" && <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />}
                  {r.status === "failed" && <XCircle className="h-4 w-4 shrink-0 text-destructive" />}
                  {r.status === "skipped" && <MinusCircle className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className={cn("flex-1 truncate text-sm font-medium", r.status === "skipped" && "text-muted-foreground")}>{r.name}</span>
                  {r.status === "skipped" && <span className="shrink-0 text-xs text-muted-foreground">已跳过</span>}
                  {r.error && <span className="shrink-0 max-w-[12rem] truncate text-xs text-destructive" title={r.error}>{r.error}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        <DialogFooter>
          {step === "idle" && (
            <>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>
                取消
              </Button>
              <Button onClick={() => setStep("preview")} disabled={!canPreview}>
                下一步
              </Button>
            </>
          )}
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={() => setStep("idle")} disabled={isLoading}>
                返回
              </Button>
              <Button onClick={handleImport} disabled={isLoading || newCount === 0}>
                {isLoading ? "导入中…" : newCount === 0 ? "全部已存在" : `确认导入 ${newCount} 个`}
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
