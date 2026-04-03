"use client";

import { CheckCircle2, Loader2, XCircle } from "lucide-react";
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

export function MCPServerTestDialog({ serverId, onClose }: MCPServerTestDialogProps) {
  const [result, setResult] = useState<MCPServerTestResult | null>(null);
  const testServer = useTestMCPServer(serverId ?? "");

  useEffect(() => {
    if (serverId) {
      setResult(null);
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
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>测试 MCP 服务</DialogTitle>
        </DialogHeader>
        <div className="py-4">
          {result ? (
            <Alert variant={result.success ? "default" : "destructive"}>
              {result.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
              <AlertTitle>{result.success ? "连接正常" : "连接失败"}</AlertTitle>
              <AlertDescription>
                {result.success ? <p>已发现 {result.tools.length} 个工具。</p> : null}
                {result.error_message ? <p className="mt-2">{result.error_message}</p> : null}
                {result.tools.length ? (
                  <div className="mt-3 rounded-md border bg-background p-3">
                    <div className="space-y-2 text-sm">
                      {result.tools.map((tool) => (
                        <div key={tool.name}>
                          <div className="font-medium">{tool.name}</div>
                          {tool.description ? <div className="text-muted-foreground">{tool.description}</div> : null}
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
