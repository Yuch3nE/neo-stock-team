import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTestLLMConfig } from "@/hooks/use-llm-configs";
import type { LLMTestResult } from "@/types/api";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";

interface ModelTestDialogProps {
  configId: string | null;
  onClose: () => void;
}

export function ModelTestDialog({ configId, onClose }: ModelTestDialogProps) {
  const [prompt, setPrompt] = useState("hi");
  const [result, setResult] = useState<LLMTestResult | null>(null);
  
  const testConfig = useTestLLMConfig();

  useEffect(() => {
    // 每次打开重新清空结果
    if (configId) {
      setResult(null);
      setPrompt("hi");
    }
  }, [configId]);

  async function handleTest() {
    if (!configId) return;
    try {
      const res = await testConfig.mutateAsync({ id: configId, body: { prompt } });
      setResult(res);
    } catch (err: unknown) {
      setResult({
        success: false,
        error_type: "NetworkError",
        latency_ms: null,
        model_response: null,
        error_message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return (
    <Dialog open={!!configId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>测试连接连通性</DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="prompt">测试提示词</Label>
            <Input
              id="prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="hi"
              disabled={testConfig.isPending}
            />
          </div>

          {result && (
            <div className="mt-2 text-sm rounded-md border p-3 bg-muted/30">
              <div className="flex items-center gap-2 mb-2 font-medium">
                {result.success ? (
                  <><CheckCircle2 className="h-4 w-4 text-green-500" /> 测试成功</>
                ) : (
                  <><XCircle className="h-4 w-4 text-destructive" /> 测试失败</>
                )}
              </div>
              {result.latency_ms !== null && (
                <div className="text-muted-foreground mb-1">
                  延迟: {result.latency_ms.toFixed(0)} ms
                </div>
              )}
              {result.model_response && (
                <div className="mt-2">
                  <div className="text-xs text-muted-foreground mb-1">模型响应：</div>
                  <div className="bg-background border rounded p-2 text-foreground whitespace-pre-wrap">
                    {result.model_response}
                  </div>
                </div>
              )}
              {result.error_message && (
                <div className="mt-2 text-destructive">
                  [{result.error_type}]: {result.error_message}
                </div>
              )}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={testConfig.isPending}>
            关闭
          </Button>
          <Button onClick={handleTest} disabled={testConfig.isPending || !prompt}>
            {testConfig.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            测试
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}