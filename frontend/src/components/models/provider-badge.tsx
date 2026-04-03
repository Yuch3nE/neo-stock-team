"use client";

import type { LucideIcon } from "lucide-react";
import { Bot, Brain, Cpu, Layers3, Plug, Sparkles, Target } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type ProviderMeta = {
  label: string;
  icon: LucideIcon;
  className: string;
};

const PROVIDER_META: Record<string, ProviderMeta> = {
  openai: {
    label: "OpenAI",
    icon: Sparkles,
    className: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  },
  anthropic: {
    label: "Anthropic",
    icon: Brain,
    className: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  },
  deepseek: {
    label: "DeepSeek",
    icon: Bot,
    className: "border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  },
  dashscope: {
    label: "DashScope",
    icon: Layers3,
    className: "border-orange-500/20 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  },
  gemini: {
    label: "Gemini",
    icon: Target,
    className: "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:text-violet-300",
  },
  litellm: {
    label: "LiteLLM",
    icon: Cpu,
    className: "border-slate-500/20 bg-slate-500/10 text-slate-700 dark:text-slate-300",
  },
  openai_compatible: {
    label: "OpenAI Compatible",
    icon: Plug,
    className: "border-cyan-500/20 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
  },
};

export function getProviderMeta(provider: string): ProviderMeta {
  return (
    PROVIDER_META[provider] ?? {
      label: provider,
      icon: Cpu,
      className: "border-border bg-muted/40 text-foreground",
    }
  );
}

interface ProviderBadgeProps {
  provider: string;
  className?: string;
}

export function ProviderBadge({ provider, className }: ProviderBadgeProps) {
  const { label, icon: Icon, className: toneClassName } = getProviderMeta(provider);

  return (
    <Badge variant="outline" className={cn("inline-flex items-center gap-1.5 font-medium", toneClassName, className)}>
      <Icon className="size-3.5 shrink-0" />
      <span>{label}</span>
    </Badge>
  );
}
