import { type LucideIcon, AlertCircle, CheckCircle2, Clock3, Loader2 } from "lucide-react";

import type { BadgeVariant } from "@/lib/status";

export interface WorkspaceStatusMeta {
  label: string;
  badgeVariant: BadgeVariant;
  icon: LucideIcon;
  panelClassName: string;
  accentClassName: string;
}

const DEFAULT_META: WorkspaceStatusMeta = {
  label: "等待中",
  badgeVariant: "outline",
  icon: Clock3,
  panelClassName: "border-border/60 bg-background/80",
  accentClassName: "text-muted-foreground",
};

export function getWorkspaceStatusMeta(status: string | null | undefined): WorkspaceStatusMeta {
  switch (status) {
    case "running":
      return {
        label: "运行中",
        badgeVariant: "secondary",
        icon: Loader2,
        panelClassName: "border-primary/25 bg-primary/5",
        accentClassName: "text-primary",
      };
    case "completed":
      return {
        label: "已完成",
        badgeVariant: "default",
        icon: CheckCircle2,
        panelClassName: "border-border/70 bg-card",
        accentClassName: "text-foreground",
      };
    case "failed":
      return {
        label: "失败",
        badgeVariant: "destructive",
        icon: AlertCircle,
        panelClassName: "border-destructive/25 bg-destructive/5",
        accentClassName: "text-destructive",
      };
    case "pending":
    default:
      return DEFAULT_META;
  }
}
