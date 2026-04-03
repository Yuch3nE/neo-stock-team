"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ExternalLink, LoaderCircle, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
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
          "max-w-[92%] rounded-2xl border px-3 py-2 text-sm leading-6 transition-colors",
          isUser
            ? "border-primary/20 bg-primary/10 text-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
            : "w-full border-border/50 bg-background/25 text-foreground/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]"
        )}
      >
        <div className="mb-1 flex items-center gap-2 text-[10px] font-medium tracking-[0.24em] uppercase text-muted-foreground">
          <span className="font-mono">{isUser ? "You" : "Assistant"}</span>
          {!isUser ? (
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                isStreaming ? "bg-primary animate-pulse" : "bg-muted-foreground/60"
              )}
            />
          ) : null}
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

function getDraftPreview(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "生成后会在这里预览。";
  }
  return normalized.length > 88 ? `${normalized.slice(0, 88)}…` : normalized;
}

export function AgentGuidanceCopilot({ agentContext, onApplyDraft }: AgentGuidanceCopilotProps) {
  const [copilotLlmConfigId, setCopilotLlmConfigId] = useState("");
  const [messages, setMessages] = useState<GuidanceCopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [candidateDraft, setCandidateDraft] = useState("");
  const [suggestedFollowups, setSuggestedFollowups] = useState<string[]>([]);
  const [draftExpanded, setDraftExpanded] = useState(false);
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
  const hasCandidateDraft = candidateDraft.trim().length > 0;
  const draftStatusLabel = copilot.isStreaming ? "生成中" : hasCandidateDraft ? "已更新" : "待生成";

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
    <Card className="h-full border-border/50 bg-[linear-gradient(180deg,rgba(255,255,255,0.045),rgba(255,255,255,0.018))] shadow-[0_24px_64px_rgba(0,0,0,0.32)] backdrop-blur-xl">
      <CardContent className="flex h-[calc(100vh-14rem)] min-h-[42rem] flex-col gap-4 pt-4">
        <div className="rounded-[24px] border border-border/50 bg-background/20 px-3 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-foreground">Copilot</div>
              <div className="mt-1 flex items-center gap-2 text-[10px] uppercase text-muted-foreground">
                <span className="font-mono">ide</span>
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    copilot.isStreaming ? "bg-primary animate-pulse" : "bg-emerald-400/80"
                  )}
                />
                <span className="font-mono">{copilot.isStreaming ? "streaming" : "idle"}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {copilotLlmConfigId ? (
              <Badge variant="outline" className="rounded-full border-border/60 bg-background/40 px-2.5 text-[10px] font-mono uppercase">
                ready
              </Badge>
            ) : null}
            <Link href="/models" target="_blank" title="前往模型管理">
              <Button variant="ghost" size="icon-sm" type="button" className="rounded-full">
                <ExternalLink className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
        </div>

        <div className="rounded-[22px] border border-border/60 bg-background/30 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="font-mono text-[10px] font-medium tracking-[0.24em] uppercase text-muted-foreground">Model</div>
            <div className="font-mono text-[10px] uppercase text-muted-foreground">{isLlmConfigsLoading ? "loading" : "dedicated"}</div>
          </div>
          <select
            className="flex h-10 w-full rounded-xl border border-border/60 bg-background/75 px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
            value={copilotLlmConfigId}
            onChange={(e) => setCopilotLlmConfigId(e.target.value)}
            disabled={isLlmConfigsLoading}
          >
            <option value="">{isLlmConfigsLoading ? "加载模型..." : "选择模型"}</option>
            {llmConfigs?.map((config) => (
              <option key={config.id} value={config.id}>
                {config.name}（{config.provider} / {config.model}）
              </option>
            ))}
          </select>
        </div>

        <div ref={scrollAreaRef} className="min-h-0 flex-1">
          <ScrollArea className="h-full rounded-[26px] border border-border/50 bg-background/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
            <div className="flex items-center justify-between border-b border-border/40 px-4 py-3">
              <div className="font-mono text-[10px] font-medium tracking-[0.24em] uppercase text-muted-foreground">Thread</div>
              <div className="font-mono text-[10px] uppercase text-muted-foreground">{messages.length ? `${messages.length} msg` : "new"}</div>
            </div>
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
                <div className="rounded-[20px] border border-dashed border-border/50 bg-muted/10 px-4 py-8 text-center text-sm text-muted-foreground">
                  从目标、边界或协作方式开始。
                </div>
              )}
            </div>
          </ScrollArea>
        </div>

        {suggestedFollowups.length ? (
          <div className="flex flex-wrap gap-2">
            {suggestedFollowups.map((followup) => (
              <Button
                key={followup}
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full border-border/60 bg-background/25 font-mono text-[11px]"
                onClick={() => setInput(followup)}
              >
                {followup}
              </Button>
            ))}
          </div>
        ) : null}

        <div className="rounded-[24px] border border-border/60 bg-background/30 p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="font-mono text-[10px] font-medium tracking-[0.24em] uppercase text-muted-foreground">Compose</div>
            <div className="flex items-center gap-2 font-mono text-[10px] uppercase text-muted-foreground">
              {copilot.isStreaming ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}
              {copilot.isStreaming ? "streaming" : "ready"}
            </div>
          </div>
          <Textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            rows={4}
            className="min-h-[110px] resize-none border-0 bg-transparent px-0 py-0 shadow-none focus-visible:ring-0"
            placeholder="描述目标、边界或输出偏好..."
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <div className="text-[11px] text-muted-foreground">更像在 IDE 里给助手下指令。</div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="font-mono"
                onClick={handleSummarizeDraft}
                disabled={copilot.isStreaming || !copilotLlmConfigId}
              >
                Draft
              </Button>
              <Button type="button" size="sm" className="font-mono" onClick={handleSend} disabled={copilot.isStreaming || !input.trim()}>
                Send
              </Button>
            </div>
          </div>
        </div>

        <div className="rounded-[24px] border border-border/60 bg-background/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
          <div className="flex items-center justify-between gap-3 px-3 py-3">
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => setDraftExpanded((current) => !current)}
              aria-expanded={draftExpanded}
            >
              <div className="flex items-center gap-2">
                <div className="font-mono text-[10px] font-medium tracking-[0.24em] uppercase text-muted-foreground">Draft</div>
                <Badge variant="outline" className="rounded-full border-border/60 bg-background/40 px-2 font-mono text-[10px] uppercase">
                  {draftStatusLabel}
                </Badge>
              </div>
              <div className="mt-1 truncate pr-2 text-sm text-muted-foreground">{getDraftPreview(candidateDraft)}</div>
            </button>

            <div className="flex items-center gap-1.5">
              <Button type="button" variant="outline" size="sm" className="font-mono" onClick={handleApplyDraft} disabled={!hasCandidateDraft}>
                Apply
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="rounded-full"
                onClick={() => setDraftExpanded((current) => !current)}
                aria-label={draftExpanded ? "收起草稿" : "展开草稿"}
                aria-expanded={draftExpanded}
              >
                <ChevronDown className={cn("h-4 w-4 transition-transform", draftExpanded && "rotate-180")} />
              </Button>
            </div>
          </div>

          {draftExpanded ? (
            <div className="space-y-3 border-t border-border/60 px-3 py-3">
              <div className="rounded-[20px] bg-muted/15 p-3 text-sm leading-6 text-foreground">
                {hasCandidateDraft ? (
                  <div className="whitespace-pre-wrap break-words">{candidateDraft}</div>
                ) : (
                  <div className="text-muted-foreground">生成后会在这里出现完整草稿。</div>
                )}
              </div>

              {hasCandidateDraft ? (
                <div className="space-y-2">
                  <div className="font-mono text-[10px] font-medium tracking-[0.24em] uppercase text-muted-foreground">Diff</div>
                  <div className="rounded-[20px] border border-border/60 bg-background/50 p-3 text-sm leading-6">
                    {hasDiff ? (
                      <div className="whitespace-pre-wrap break-words">{renderDraftDiffSegments(draftDiffSegments)}</div>
                    ) : (
                      <div className="text-muted-foreground">已和左侧保持一致。</div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
