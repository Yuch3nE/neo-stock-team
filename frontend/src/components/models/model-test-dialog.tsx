import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useTestLLMConfig } from "@/hooks/use-llm-configs";
import type { LLMTestResult } from "@/types/api";

interface ModelTestDialogProps {
  configId: string | null;
  onClose: () => void;
}

export function ModelTestDialog({ configId, onClose }: ModelTestDialogProps) {
  const [prompt, setPrompt] = useState("hi");
  const [result, setResult] = useState<LLMTestResult | null>(null);
  const testConfig = useTestLLMConfig();

  useEffect(() => {
    if (configId) {
      setResult(null);
      setPrompt("hi");
    }
  }, [configId]);

  async function handleTest() {
    if (!configId) return;
    try {
      const response = await testConfig.mutateAsync({ id: configId, body: { prompt } });
      setResult(response);
    } catch (error: unknown) {
      setResult({
        success: false,
        error_type: "NetworkError",
        latency_ms: null,
        model_response: null,
        error_message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return (
    <Dialog open={!!configId} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>测试连接连通性</DialogTitle>
        </DialogHeader>
        <div className="py-4">
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="prompt">测试提示词</FieldLabel>
              <Input
                id="prompt"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="hi"
                disabled={testConfig.isPending}
              />
            </Field>

            {result ? (
              <Alert variant={result.success ? "default" : "destructive"}>
                {result.success ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                <AlertTitle>{result.success ? "测试成功" : "测试失败"}</AlertTitle>
                <AlertDescription>
                  {result.latency_ms !== null ? <p>延迟: {result.latency_ms.toFixed(0)} ms</p> : null}
                  {result.model_response ? (
                    <div className="mt-2 rounded-md border bg-background p-2 whitespace-pre-wrap text-foreground">{result.model_response}</div>
                  ) : null}
                  {result.error_message ? (
                    <p className="mt-2">
                      [{result.error_type}]: {result.error_message}
                    </p>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}
          </FieldGroup>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={testConfig.isPending}>
            关闭
          </Button>
          <Button onClick={handleTest} disabled={testConfig.isPending || !prompt}>
            {testConfig.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            测试
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
