"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useAgentGuidanceCopilot } from "@/hooks/use-agents";
import { useLLMConfigs } from "@/hooks/use-llm-configs";
import { cn } from "@/lib/utils";
import type {
  GuidanceCopilotAgentContext,
  GuidanceCopilotMessage,
  GuidanceCopilotStreamEvent,
} from "@/types/api";

interface AgentGuidanceCopilotProps {
  agentContext: GuidanceCopilotAgentContext;
  onApplyDraft: (draft: string) => void;
}

type DraftDiffSegment = {
  kind: "equal" | "add" | "remove";
  text: string;
};

function splitDiffLines(text: string): string[] {
  if (!text) {
    return [];
  }
  const lines = text.split("\n");
  return lines.flatMap((line, index) => (index < lines.length - 1 ? [`${line}\n`] : [line]));
}

function buildDraftDiffSegments(before: string, after: string): DraftDiffSegment[] {
  const left = splitDiffLines(before);
  const right = splitDiffLines(after);
  const dp = Array.from({ length: left.length + 1 }, () => Array<number>(right.length + 1).fill(0));

  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      if (left[i] === right[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const segments: DraftDiffSegment[] = [];
  let i = 0;
  let j = 0;

  function pushSegment(kind: DraftDiffSegment["kind"], text: string) {
    if (!text) {
      return;
    }
    const previous = segments[segments.length - 1];
    if (previous && previous.kind === kind) {
      previous.text += text;
      return;
    }
    segments.push({ kind, text });
  }

  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      pushSegment("equal", left[i]);
      i += 1;
      j += 1;
      continue;
    }
    if (dp[i + 1][j] >= dp[i][j + 1]) {
      pushSegment("remove", left[i]);
      i += 1;
    } else {
      pushSegment("add", right[j]);
      j += 1;
    }
  }

  while (i < left.length) {
    pushSegment("remove", left[i]);
    i += 1;
  }
  while (j < right.length) {
    pushSegment("add", right[j]);
    j += 1;
  }

  return segments;
}

function renderDraftDiffSegments(segments: DraftDiffSegment[]) {
  return segments.map((segment, index) => {
    if (segment.kind === "add") {
      return (
        <span
          key={`diff-${segment.kind}-${index}`}
          className="rounded-md bg-emerald-500/15 px-1 py-0.5 text-emerald-200"
        >
          {segment.text}
        </span>
      );
    }
    if (segment.kind === "remove") {
      return (
        <span
          key={`diff-${segment.kind}-${index}`}
          className="rounded-md bg-rose-500/12 px-1 py-0.5 text-rose-200 line-through"
        >
          {segment.text}
        </span>
      );
    }
    return (
      <span key={`diff-${segment.kind}-${index}`} className="text-muted-foreground/85">
        {segment.text}
      </span>
    );
  });
}

function TypingCursor() {
  return <span className="ml-1 inline-block h-4 w-px rounded-full bg-primary align-middle animate-pulse" />;
}

function MessageBubble({
  message,
  isStreaming,
}: {
  message: GuidanceCopilotMessage;
  isStreaming?: boolean;
}) {
  const isUser = message.role === "user";
  const displayContent =
    !isUser && isStreaming && !message.content.trim() ? "正在生成回复..." : message.content;

  return (
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[88%] rounded-2xl border px-3 py-2 text-sm leading-6 transition-colors",
          isUser
            ? "border-primary/30 bg-primary/10 text-foreground"
            : "border-border/70 bg-muted/40 text-muted-foreground"
        )}
      >
        <div className="mb-1 text-[11px] font-medium tracking-[0.24em] uppercase text-muted-foreground">
          {isUser ? "你" : "Copilot"}
        </div>
        <div className="whitespace-pre-wrap break-words">
          {displayContent}
          {!isUser && isStreaming ? <TypingCursor /> : null}
        </div>
      </div>
    </div>
  );
}

function updateAssistantMessage(
  current: GuidanceCopilotMessage[],
  content: string
): GuidanceCopilotMessage[] {
  if (!current.length || current[current.length - 1]?.role !== "assistant") {
    return [...current, { role: "assistant", content }];
  }

  const next = [...current];
  next[next.length - 1] = {
    ...next[next.length - 1],
    content,
  };
  return next;
}

function applyDraftFromEvent(
  event: GuidanceCopilotStreamEvent,
  setCandidateDraft: (draft: string) => void,
  setSuggestedFollowups: (followups: string[]) => void
) {
  const candidateDraft = event.data.candidate_guidance_prompt;
  const suggestedFollowups = event.data.suggested_followups;

  if (typeof candidateDraft === "string") {
    setCandidateDraft(candidateDraft);
  }
  if (Array.isArray(suggestedFollowups)) {
    setSuggestedFollowups(
      suggestedFollowups.filter((followup): followup is string => typeof followup === "string")
    );
  }
}

export function AgentGuidanceCopilot({ agentContext, onApplyDraft }: AgentGuidanceCopilotProps) {
  const [copilotLlmConfigId, setCopilotLlmConfigId] = useState("");
  const [messages, setMessages] = useState<GuidanceCopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [candidateDraft, setCandidateDraft] = useState("");
  const [suggestedFollowups, setSuggestedFollowups] = useState<string[]>([]);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const { data: llmConfigs, isLoading: isLlmConfigsLoading } = useLLMConfigs();
  const copilot = useAgentGuidanceCopilot();
  const currentGuidancePrompt = agentContext.guidance_prompt ?? "";
  const draftDiffSegments = useMemo(
    () => buildDraftDiffSegments(currentGuidancePrompt, candidateDraft),
    [currentGuidancePrompt, candidateDraft]
  );
  const hasDiff = useMemo(
    () =>
      candidateDraft.trim().length > 0 &&
      draftDiffSegments.some((segment) => segment.kind !== "equal"),
    [candidateDraft, draftDiffSegments]
  );

  useEffect(() => {
    const viewport = scrollAreaRef.current?.querySelector('[data-slot="scroll-area-viewport"]');
    if (!(viewport instanceof HTMLElement)) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      viewport.scrollTo({ top: viewport.scrollHeight, behavior: "smooth" });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [candidateDraft, copilot.isStreaming, messages]);

  async function runCopilot(mode: "chat" | "summarize_to_draft", promptText?: string) {
    if (!copilotLlmConfigId) {
      toast.error("请先选择 Copilot 模型");
      return;
    }

    const previousMessages = messages;
    const previousCandidateDraft = candidateDraft;
    const previousSuggestedFollowups = suggestedFollowups;
    const nextMessages = promptText
      ? [...messages, { role: "user", content: promptText } satisfies GuidanceCopilotMessage]
      : messages;

    setMessages([...nextMessages, { role: "assistant", content: "" }]);
    setSuggestedFollowups([]);
    if (promptText) {
      setInput("");
    }

    try {
      let assistantMessage = "";

      await copilot.stream(
        {
          copilot_llm_config_id: copilotLlmConfigId,
          agent_context: agentContext,
          messages: nextMessages,
          mode,
        },
        {
          onEvent(event) {
            if (event.event_type === "assistant.delta") {
              const delta = event.data.delta;
              if (typeof delta !== "string") {
                return;
              }
              assistantMessage += delta;
              setMessages((current) => updateAssistantMessage(current, assistantMessage));
              return;
            }

            if (event.event_type === "assistant.completed") {
              const completedMessage = event.data.assistant_message;
              if (typeof completedMessage !== "string") {
                return;
              }
              assistantMessage = completedMessage;
              setMessages((current) => updateAssistantMessage(current, assistantMessage));
              return;
            }

            if (event.event_type === "draft.ready") {
              applyDraftFromEvent(event, setCandidateDraft, setSuggestedFollowups);
              return;
            }

            if (event.event_type === "completed") {
              const completedMessage = event.data.assistant_message;
              if (typeof completedMessage === "string") {
                assistantMessage = completedMessage;
                setMessages((current) => updateAssistantMessage(current, assistantMessage));
              }
              applyDraftFromEvent(event, setCandidateDraft, setSuggestedFollowups);
            }
          },
        }
      );
    } catch (err: unknown) {
      setMessages(previousMessages);
      setCandidateDraft(previousCandidateDraft);
      setSuggestedFollowups(previousSuggestedFollowups);
      if (promptText) {
        setInput(promptText);
      }
      toast.error(err instanceof Error ? err.message : "Guidance Copilot 调用失败");
    }
  }

  function handleSend() {
    const promptText = input.trim();
    if (!promptText) {
      return;
    }
    void runCopilot("chat", promptText);
  }

  function handleSummarizeDraft() {
    void runCopilot("summarize_to_draft");
  }

  function handleApplyDraft() {
    if (!candidateDraft.trim()) {
      return;
    }
    onApplyDraft(candidateDraft);
    toast.success("已应用到 Guidance Prompt");
  }

  return (
    <Card className="h-full border-border/70 bg-card/95">
      <CardHeader className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              Guidance Copilot
            </CardTitle>
            <CardDescription>通过多轮对话生成和优化 Agent 的工作指导。</CardDescription>
          </div>
          <Badge variant="outline">临时会话</Badge>
        </div>
      </CardHeader>

      <CardContent className="flex h-[calc(100vh-14rem)] min-h-[42rem] flex-col gap-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">Copilot 模型</div>
              <div className="text-xs text-muted-foreground">
                仅用于生成工作指导，不影响 Agent 运行模型
              </div>
            </div>
            <Link href="/models" target="_blank" title="前往模型管理新增配置">
              <Button variant="outline" size="icon-sm" type="button">
                <ExternalLink className="h-4 w-4" />
              </Button>
            </Link>
          </div>
          <select
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
            value={copilotLlmConfigId}
            onChange={(e) => setCopilotLlmConfigId(e.target.value)}
            disabled={isLlmConfigsLoading}
          >
            <option value="">-- 请选择 Copilot 模型 --</option>
            {llmConfigs?.map((config) => (
              <option key={config.id} value={config.id}>
                {config.name}（{config.provider} / {config.model}）
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-xl border border-border/60 bg-muted/25 p-3 text-xs leading-6 text-muted-foreground">
          当前上下文会实时读取左侧编辑内容：名称、角色描述、System Prompt 和 Guidance Prompt。
        </div>

        <div ref={scrollAreaRef} className="min-h-0 flex-1">
          <ScrollArea className="h-full rounded-xl border border-border/60 bg-background/60">
            <div className="space-y-3 p-4">
              {messages.length ? (
                messages.map((message, index) => (
                  <MessageBubble
                    key={`${message.role}-${index}`}
                    message={message}
                    isStreaming={copilot.isStreaming && index === messages.length - 1 && message.role === "assistant"}
                  />
                ))
              ) : (
                <div className="rounded-2xl border border-dashed border-border/60 bg-muted/20 px-4 py-10 text-center text-sm text-muted-foreground">
                  从右侧开始描述这个 Agent 的研究风格、输出要求、风险边界和协作方式，Copilot 会帮你收敛成可直接使用的 guidance_prompt。
                </div>
              )}
            </div>
          </ScrollArea>
        </div>

        {suggestedFollowups.length ? (
          <div className="space-y-2">
            <div className="text-xs font-medium tracking-[0.2em] uppercase text-muted-foreground">推荐追问</div>
            <div className="flex flex-wrap gap-2">
              {suggestedFollowups.map((followup) => (
                <Button key={followup} type="button" variant="outline" size="sm" onClick={() => setInput(followup)}>
                  {followup}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="space-y-2">
          <div className="text-xs font-medium tracking-[0.2em] uppercase text-muted-foreground">继续对话</div>
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={4}
            placeholder="例如：请强调不要只看单一利好；必须引用可验证数据；结论要保守一些。"
          />
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {copilot.isStreaming ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
              {copilot.isStreaming ? "Copilot 正在流式整理本轮工作指导..." : "支持多轮对话，候选草稿会持续更新。"}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleSummarizeDraft}
                disabled={copilot.isStreaming || !copilotLlmConfigId}
              >
                整理草稿
              </Button>
              <Button type="button" onClick={handleSend} disabled={copilot.isStreaming || !input.trim()}>
                发送
              </Button>
            </div>
          </div>
        </div>

        <Separator />

        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium">候选草稿</div>
              <div className="text-xs text-muted-foreground">确认无误后再应用到左侧 Guidance Prompt。</div>
            </div>
            <Button type="button" variant="outline" onClick={handleApplyDraft} disabled={!candidateDraft.trim()}>
              应用到 Guidance Prompt
            </Button>
          </div>

          <div className="rounded-xl border border-border/60 bg-muted/20 p-3 text-sm leading-6 text-foreground">
            {candidateDraft.trim() ? (
              <div className="whitespace-pre-wrap break-words">{candidateDraft}</div>
            ) : (
              <div className="text-muted-foreground">候选草稿会在 Copilot 回复后出现在这里。</div>
            )}
          </div>

          {candidateDraft.trim() ? (
            <div className="space-y-2">
              <div className="text-xs font-medium tracking-[0.2em] uppercase text-muted-foreground">
                与当前 Guidance Prompt 的差异
              </div>
              <div className="rounded-xl border border-border/60 bg-background/60 p-3 text-sm leading-6">
                {hasDiff ? (
                  <div className="whitespace-pre-wrap break-words">{renderDraftDiffSegments(draftDiffSegments)}</div>
                ) : (
                  <div className="text-muted-foreground">当前候选草稿已经与左侧 Guidance Prompt 保持一致。</div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
