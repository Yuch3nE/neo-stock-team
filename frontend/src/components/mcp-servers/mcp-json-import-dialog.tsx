"use client";

import { CheckCircle2, FileJson, XCircle } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useCreateMCPServer } from "@/hooks/use-mcp-servers";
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
}

interface ImportResultItem {
  name: string;
  status: "created" | "failed";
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

function buildParsedServers(config: MCPJsonConfig): ParsedServer[] {
  return Object.entries(config.mcpServers).map(([key, server]) => ({
    id: key,
    name: key,
    transport_type: normalizeTransport(server.type),
    uri: server.url,
    command: server.command,
    args: server.args,
    headers: server.headers,
    env: server.env,
  }));
}

export function MCPJsonImportDialog() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("idle");
  const [jsonText, setJsonText] = useState("");
  const [parseError, setParseError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ParsedServer[]>([]);
  const [results, setResults] = useState<ImportResultItem[]>([]);

  const createServer = useCreateMCPServer();

  function reset() {
    setStep("idle");
    setJsonText("");
    setParseError(null);
    setPreview([]);
    setResults([]);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) reset();
  }

  function handleTextChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const text = e.target.value;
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
      setPreview(buildParsedServers(parsed));
    }
  }

  async function handleImport() {
    if (!preview.length) return;
    setStep("done");
    const resultList: ImportResultItem[] = [];
    for (const server of preview) {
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
    if (failCount === 0) {
      toast.success(`成功导入 ${okCount} 个 MCP 服务器`);
    } else {
      toast.warning(`${okCount} 个成功，${failCount} 个失败`);
    }
  }

  const isLoading = createServer.isPending;
  const canPreview = preview.length > 0 && !parseError;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant="outline" />}>
        <FileJson className="mr-2 h-4 w-4" />
        JSON 导入
      </DialogTrigger>

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>从 JSON 导入 MCP 服务器</DialogTitle>
        </DialogHeader>

        {step === "idle" && (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">
              粘贴 Claude/Cursor 格式的 MCP 配置 JSON（包含 <code className="rounded bg-muted px-1 text-xs">mcpServers</code> 键）。
            </p>
            <textarea
              className={cn(
                "h-52 w-full resize-none rounded-md border bg-muted/20 p-3 font-mono text-xs outline-none transition-colors focus:border-primary focus:ring-1 focus:ring-primary",
                parseError && jsonText.trim() ? "border-destructive" : "border-border/70"
              )}
              placeholder={'{\n  "mcpServers": {\n    "my-server": {\n      "type": "streamablehttp",\n      "url": "https://..."\n    }\n  }\n}'}
              value={jsonText}
              onChange={handleTextChange}
              spellCheck={false}
            />
            {parseError && jsonText.trim() && (
              <p className="text-xs text-destructive">{parseError}</p>
            )}
            {canPreview && (
              <div className="rounded-md border bg-muted/20 p-3">
                <p className="mb-1.5 text-xs font-medium text-muted-foreground">将导入 {preview.length} 个服务器：</p>
                <ul className="space-y-1">
                  {preview.map((s) => (
                    <li key={s.id} className="flex items-center gap-2 text-xs">
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-primary">{s.transport_type}</span>
                      <span className="font-medium">{s.name}</span>
                      {s.uri && <span className="truncate text-muted-foreground">{s.uri}</span>}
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
                <li key={r.name} className="flex items-center gap-2 text-sm">
                  {r.status === "created" ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" />
                  ) : (
                    <XCircle className="h-4 w-4 shrink-0 text-destructive" />
                  )}
                  <span className="font-medium">{r.name}</span>
                  {r.error && <span className="text-xs text-muted-foreground">{r.error}</span>}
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
              <Button onClick={handleImport} disabled={isLoading}>
                {isLoading ? "导入中…" : `确认导入 ${preview.length} 个`}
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
