"use client";

import { CheckCircle2, ChevronDown, ChevronRight, Loader2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useTestMCPServer } from "@/hooks/use-mcp-servers";
import type { MCPServerTestResult } from "@/types/api";

interface MCPServerTestDialogProps {
  serverId: string | null;
  onClose: () => void;
}

function getBriefToolDescription(description: string | null | undefined): string {
  const normalized = (description ?? "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "暂无工具介绍";
  }

  return normalized.length > 36 ? `${normalized.slice(0, 36)}...` : normalized;
}

function formatJsonForDisplay(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }

  const formatted = JSON.stringify(value, null, 2);
  return formatted ?? String(value);
}

export function MCPServerTestDialog({ serverId, onClose }: MCPServerTestDialogProps) {
  const [result, setResult] = useState<MCPServerTestResult | null>(null);
  const [expandedToolName, setExpandedToolName] = useState("");
  const testServer = useTestMCPServer(serverId ?? "");

  useEffect(() => {
    if (serverId) {
      setResult(null);
      setExpandedToolName("");
    }
  }, [serverId]);

  async function handleTest() {
    if (!serverId) return;
    try {
      const response = await testServer.mutateAsync();
      setResult(response);
    } catch (error: unknown) {
      setResult({
        success: false,
        tools: [],
        error_message: error instanceof Error ? error.message : "测试失败",
      });
    }
  }

  return (
    <Dialog open={!!serverId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>测试 MCP 服务</DialogTitle>
        </DialogHeader>
        <div className="overflow-x-hidden overflow-y-auto py-4">
          {result ? (
            <Alert variant={result.success ? "default" : "destructive"} className="min-w-0">
              {result.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              <AlertTitle>{result.success ? "连接正常" : "连接失败"}</AlertTitle>
              <AlertDescription className="min-w-0">
                {result.success ? <p>已发现 {result.tools.length} 个工具。</p> : null}
                {result.error_message ? <p className="mt-2">{result.error_message}</p> : null}
                {result.tools.length ? (
                  <div className="mt-3 min-w-0 rounded-md border bg-background p-3">
                    <div className="max-h-72 overflow-x-hidden overflow-y-auto rounded-md border">
                      {result.tools.map((tool) => (
                        <div key={tool.name} className="border-b last:border-b-0">
                          <button
                            type="button"
                            className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-left hover:bg-muted/40"
                            aria-expanded={expandedToolName === tool.name}
                            onClick={() => {
                              setExpandedToolName((previous) => (previous === tool.name ? "" : tool.name));
                            }}
                          >
                            <div className="min-w-0">
                              <div className="truncate font-medium text-foreground">{tool.name}</div>
                              <div className="truncate text-xs text-muted-foreground">{getBriefToolDescription(tool.description)}</div>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                              <span>{expandedToolName === tool.name ? "收起介绍" : "展开介绍"}</span>
                              {expandedToolName === tool.name ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                            </div>
                          </button>

                          {expandedToolName === tool.name ? (
                            <div className="space-y-2 border-t bg-muted/20 p-3 text-sm text-muted-foreground">
                              <div>{tool.description || "这个工具没有额外说明。"}</div>
                              {tool.input_schema ? (
                                <div className="max-h-40 overflow-auto rounded-md border bg-muted/30">
                                  <pre className="whitespace-pre-wrap break-all p-3 text-xs">{formatJsonForDisplay(tool.input_schema)}</pre>
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : (
            <div className="text-sm text-muted-foreground">执行连接测试后，会在这里显示可用工具列表。</div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={testServer.isPending}>
            关闭
          </Button>
          <Button onClick={handleTest} disabled={testServer.isPending}>
            {testServer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            测试并发现工具
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
