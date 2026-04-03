"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ChevronsUpDown, ExternalLink, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from "@/components/ai-elements/conversation";
import { Message, MessageContent, MessageResponse } from "@/components/ai-elements/message";
import {
  ModelSelector,
  ModelSelectorContent,
  ModelSelectorContentBody,
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorInput,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorName,
  ModelSelectorTrigger,
} from "@/components/ai-elements/model-selector";
import {
  PromptInput,
  type PromptInputMessage,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useAgentGuidanceCopilot } from "@/hooks/use-agents";
import { useLLMConfigs } from "@/hooks/use-llm-configs";
import { cn } from "@/lib/utils";
import type { GuidanceCopilotAgentContext, GuidanceCopilotMessage, GuidanceCopilotStreamEvent } from "@/types/api";

interface AgentGuidanceCopilotProps {
  agentContext: GuidanceCopilotAgentContext;
  onApplyDraft: (draft: string) => void;
}

function TypingCursor() {
  return <span className="ml-1 inline-block h-4 w-px animate-pulse rounded-full bg-primary align-middle" />;
}

function updateAssistantMessage(current: GuidanceCopilotMessage[], content: string): GuidanceCopilotMessage[] {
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
  setSuggestedFollowups: (followups: string[]) => void,
  setDraftExpanded: (expanded: boolean) => void
) {
  const candidateDraft = event.data.candidate_guidance_prompt;
  const suggestedFollowups = event.data.suggested_followups;

  if (typeof candidateDraft === "string") {
    setCandidateDraft(candidateDraft);
    setDraftExpanded(true);
  }
  if (Array.isArray(suggestedFollowups)) {
    setSuggestedFollowups(suggestedFollowups.filter((followup): followup is string => typeof followup === "string"));
  }
}

function getDraftPreview(text: string) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return "生成草稿后，这里会展示最新整理出的提示词内容。";
  }
  return normalized.length > 96 ? `${normalized.slice(0, 96)}…` : normalized;
}

function getStatusLabel(isStreaming: boolean, hasModel: boolean) {
  if (isStreaming) {
    return "生成中";
  }
  if (!hasModel) {
    return "请先选择模型";
  }
  return "就绪";
}

function renderDraftDiffSegments(
  segments: Array<{
    type: "unchanged" | "removed" | "added";
    text: string;
  }>
) {
  return segments.map((segment, index) => {
    if (segment.type === "removed") {
      return (
        <span key={`${segment.type}-${index}`} className="text-muted-foreground line-through">
          {segment.text}
        </span>
      );
    }
    if (segment.type === "added") {
      return (
        <span key={`${segment.type}-${index}`} className="text-foreground">
          {segment.text}
        </span>
      );
    }
    return <Fragment key={`${segment.type}-${index}`}>{segment.text}</Fragment>;
  });
}

export function AgentGuidanceCopilot({ agentContext, onApplyDraft }: AgentGuidanceCopilotProps) {
  const [copilotLlmConfigId, setCopilotLlmConfigId] = useState("");
  const [messages, setMessages] = useState<GuidanceCopilotMessage[]>([]);
  const [input, setInput] = useState("");
  const [candidateDraft, setCandidateDraft] = useState("");
  const [suggestedFollowups, setSuggestedFollowups] = useState<string[]>([]);
  const [draftExpanded, setDraftExpanded] = useState(false);
  const [modelSelectorOpen, setModelSelectorOpen] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

  const { data: llmConfigs, isLoading: isLlmConfigsLoading } = useLLMConfigs();
  const copilot = useAgentGuidanceCopilot();
  const hasCandidateDraft = candidateDraft.trim().length > 0;
  const statusLabel = getStatusLabel(copilot.isStreaming, !!copilotLlmConfigId);
  const draftStatusLabel = copilot.isStreaming ? "生成中" : hasCandidateDraft ? "已更新" : "待生成";
  const hasModelOptions = !!llmConfigs?.length;
  const selectedModel = llmConfigs?.find((config) => config.id === copilotLlmConfigId) ?? null;
  const currentGuidancePrompt = agentContext.guidance_prompt?.trim() ?? "";
  const groupedConfigs = (llmConfigs ?? []).reduce<Record<string, typeof llmConfigs>>((groups, config) => {
    const key = config.provider;
    if (!groups[key]) {
      groups[key] = [];
    }
    groups[key]!.push(config);
    return groups;
  }, {});
  const draftDiffSegments = useMemo(() => {
    const nextDraft = candidateDraft.trim();

    if (!nextDraft) {
      return [];
    }

    if (!currentGuidancePrompt || currentGuidancePrompt === nextDraft) {
      return [{ type: "unchanged" as const, text: nextDraft }];
    }

    return [
      { type: "removed" as const, text: currentGuidancePrompt },
      { type: "unchanged" as const, text: "\n\n↓ Draft ↓\n\n" },
      { type: "added" as const, text: nextDraft },
    ];
  }, [currentGuidancePrompt, candidateDraft]);
  const hasDiff = useMemo(() => {
    const nextDraft = candidateDraft.trim();
    return !!nextDraft && currentGuidancePrompt !== nextDraft;
  }, [currentGuidancePrompt, candidateDraft]);

  useEffect(() => {
    if (!llmConfigs?.length) {
      return;
    }

    const hasSelectedConfig = llmConfigs.some((config) => config.id === copilotLlmConfigId);
    if (hasSelectedConfig) {
      return;
    }

    setCopilotLlmConfigId(llmConfigs[0]!.id);
  }, [llmConfigs, copilotLlmConfigId]);

  useEffect(() => {
    const viewport = scrollAreaRef.current?.querySelector('[data-slot="scroll-area-viewport"]');
    if (!(viewport instanceof HTMLElement)) {
      return;
    }
    viewport.scrollTo({ top: viewport.scrollHeight, behavior: "smooth" });
  }, [messages, draftExpanded, candidateDraft]);

  async function runCopilot(mode: "chat" | "summarize_to_draft", promptText?: string) {
    if (!copilotLlmConfigId) {
      toast.error("请先选择 Copilot 模型");
      return;
    }

    const previousMessages = messages;
    const previousCandidateDraft = candidateDraft;
    const previousSuggestedFollowups = suggestedFollowups;
    const previousDraftExpanded = draftExpanded;
    const nextMessages = promptText ? [...messages, { role: "user", content: promptText } satisfies GuidanceCopilotMessage] : messages;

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
              applyDraftFromEvent(event, setCandidateDraft, setSuggestedFollowups, setDraftExpanded);
              return;
            }

            if (event.event_type === "completed") {
              const completedMessage = event.data.assistant_message;
              if (typeof completedMessage === "string") {
                assistantMessage = completedMessage;
                setMessages((current) => updateAssistantMessage(current, assistantMessage));
              }
              applyDraftFromEvent(event, setCandidateDraft, setSuggestedFollowups, setDraftExpanded);
            }
          },
        }
      );
    } catch (error: unknown) {
      setMessages(previousMessages);
      setCandidateDraft(previousCandidateDraft);
      setSuggestedFollowups(previousSuggestedFollowups);
      setDraftExpanded(previousDraftExpanded);
      if (promptText) {
        setInput(promptText);
      }
      toast.error(error instanceof Error ? error.message : "Guidance Copilot 调用失败");
    }
  }

  function handleSend(message: PromptInputMessage) {
    const promptText = message.text.trim();
    if (!promptText || copilot.isStreaming) {
      return;
    }
    void runCopilot("chat", promptText);
  }

  function handleGenerateDraft() {
    void runCopilot("summarize_to_draft");
  }

  function handleApplyDraft() {
    if (!candidateDraft.trim()) {
      return;
    }
    onApplyDraft(candidateDraft);
    toast.success("已应用到任务补充说明");
  }

  return (
    <Card className="h-full border-border/60 shadow-sm">
      <CardHeader className="border-b border-border/50">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
              <Sparkles className="size-4" />
            </div>
            <div className="min-w-0">
              <CardTitle className="text-base">提示词助手</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">帮你整理助手定位、回答规则和任务重点，生成更清晰的提示词草稿。</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant={copilot.isStreaming ? "secondary" : "outline"}>{statusLabel}</Badge>
            <Link href="/models" target="_blank" title="前往模型管理">
              <Button variant="ghost" size="icon-sm" type="button" title="Model">
                <ExternalLink />
              </Button>
            </Link>
          </div>
        </div>
      </CardHeader>

      <CardContent className="flex h-[calc(100vh-14rem)] min-h-[40rem] flex-col gap-4 pt-4">
        <Conversation ref={scrollAreaRef}>
          <ConversationContent>
            {messages.length ? (
              messages.map((message, index) => {
                const isStreaming = copilot.isStreaming && index === messages.length - 1 && message.role === "assistant";
                const displayContent = !message.content.trim() && isStreaming ? "正在生成回复..." : message.content;

                return (
                  <Message from={message.role} key={`${message.role}-${index}`}>
                    <MessageContent>
                      <div className="mb-1 flex items-center gap-2 text-[10px] font-medium tracking-[0.22em] text-muted-foreground uppercase">
                        <span className="font-mono">{message.role === "user" ? "You" : "Assistant"}</span>
                        {message.role === "assistant" ? (
                          <span className={cn("size-1.5 rounded-full", isStreaming ? "animate-pulse bg-primary" : "bg-muted-foreground/60")} />
                        ) : null}
                      </div>
                      <MessageResponse isStreaming={isStreaming}>{displayContent}</MessageResponse>
                      {message.role === "assistant" && isStreaming ? <TypingCursor /> : null}
                    </MessageContent>
                  </Message>
                );
              })
            ) : (
              <ConversationEmptyState
                icon={<Sparkles className="size-4" />}
                title="先说说你想要的助手"
                description="你可以先描述助手要做什么、怎么回答、有哪些限制，再让提示词助手帮你整理成草稿。"
              />
            )}
          </ConversationContent>
          <ConversationScrollButton />
        </Conversation>

        {suggestedFollowups.length ? (
          <div className="flex flex-wrap gap-2">
            {suggestedFollowups.map((followup) => (
              <Button key={followup} type="button" variant="outline" size="sm" onClick={() => setInput(followup)}>
                {followup}
              </Button>
            ))}
          </div>
        ) : null}

        <PromptInput onSubmit={handleSend}>
          <PromptInputBody>
            <PromptInputTextarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="告诉我这个助手要做什么、怎么回答，或者你希望我帮你调整哪里..."
            />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools>
              <ModelSelector open={modelSelectorOpen} onOpenChange={setModelSelectorOpen}>
                <ModelSelectorTrigger
                  disabled={isLlmConfigsLoading || !hasModelOptions || copilot.isStreaming}
                  render={<Button type="button" variant="outline" size="sm" className="min-w-32 max-w-44 justify-between border-border/60 bg-muted/40 font-normal" />}
                >
                  <ModelSelectorName className={cn("truncate", !selectedModel && "text-muted-foreground")}>
                    {isLlmConfigsLoading ? "加载模型..." : selectedModel?.name ?? (hasModelOptions ? "选择模型" : "暂无模型")}
                  </ModelSelectorName>
                  <ChevronsUpDown data-icon="inline-end" />
                </ModelSelectorTrigger>
                <ModelSelectorContent title="选择提示词助手使用的模型">
                  <ModelSelectorContentBody>
                    <ModelSelectorInput placeholder="搜索模型名称..." />
                    <ModelSelectorList>
                      <ModelSelectorEmpty>没有匹配的模型</ModelSelectorEmpty>
                      {Object.entries(groupedConfigs).map(([provider, configs]) => (
                        <ModelSelectorGroup key={provider} heading={provider}>
                          {configs?.map((config) => (
                            <ModelSelectorItem
                              key={config.id}
                              value={`${config.name} ${config.provider}`}
                              data-checked={config.id === copilotLlmConfigId}
                              onSelect={() => {
                                setCopilotLlmConfigId(config.id);
                                setModelSelectorOpen(false);
                              }}
                            >
                              <ModelSelectorName>{config.name}</ModelSelectorName>
                              {config.id === copilotLlmConfigId ? <Check /> : null}
                            </ModelSelectorItem>
                          ))}
                        </ModelSelectorGroup>
                      ))}
                    </ModelSelectorList>
                  </ModelSelectorContentBody>
                </ModelSelectorContent>
              </ModelSelector>
            </PromptInputTools>
            <PromptInputSubmit status={copilot.isStreaming ? "streaming" : "ready"} disabled={!input.trim() || !copilotLlmConfigId}>
              发送
            </PromptInputSubmit>
          </PromptInputFooter>
        </PromptInput>

        <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/10">
          <div className="flex items-center justify-between gap-3 px-3 py-3">
            <button
              type="button"
              className="min-w-0 flex-1 text-left"
              onClick={() => setDraftExpanded((current) => !current)}
              aria-expanded={draftExpanded}
            >
              <div className="flex items-center gap-2">
                <div className="text-sm font-medium text-foreground">草稿预览</div>
                <Badge variant="outline">{draftStatusLabel}</Badge>
              </div>
              <div className="mt-1 truncate pr-2 text-sm text-muted-foreground">{getDraftPreview(candidateDraft)}</div>
            </button>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleGenerateDraft}
                disabled={copilot.isStreaming || !copilotLlmConfigId}
                title="Compose Draft"
              >
                <Sparkles data-icon="inline-start" />
                生成草稿
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={handleApplyDraft} disabled={!hasCandidateDraft} title="Apply Draft">
                应用到表单
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setDraftExpanded((current) => !current)}
                aria-label={draftExpanded ? "收起草稿" : "展开草稿"}
                aria-expanded={draftExpanded}
              >
                <ChevronDown className={cn("transition-transform", draftExpanded && "rotate-180")} />
              </Button>
            </div>
          </div>

          {draftExpanded ? (
            <div className="border-t border-border/50 px-3 py-3 backdrop-blur-xl">
              {hasCandidateDraft ? (
                <ScrollArea className="max-h-64 rounded-lg border border-border/60 bg-background">
                  <div className="p-3 font-mono text-sm leading-6 whitespace-pre-wrap text-foreground">
                    {hasDiff ? renderDraftDiffSegments(draftDiffSegments) : candidateDraft}
                  </div>
                </ScrollArea>
              ) : (
                <Empty className="min-h-[180px] border border-dashed border-border/70 bg-background/70">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <Sparkles className="size-4" />
                    </EmptyMedia>
                    <EmptyTitle>还没有草稿</EmptyTitle>
                    <EmptyDescription>点击右侧的“生成草稿”后，整理出的提示词内容会显示在这里。</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              )}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
