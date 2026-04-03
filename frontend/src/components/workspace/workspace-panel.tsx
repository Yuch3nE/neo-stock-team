import type { ReactNode } from "react";

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type WorkspacePanelTone = "default" | "muted" | "highlight" | "danger";

interface WorkspacePanelProps {
  title?: string;
  description?: string;
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  headerClassName?: string;
  contentClassName?: string;
  tone?: WorkspacePanelTone;
  size?: "default" | "sm";
}

const toneClassNames: Record<WorkspacePanelTone, string> = {
  default: "bg-card/95 ring-foreground/10",
  muted: "bg-muted/20 ring-border",
  highlight: "bg-primary/5 ring-primary/15",
  danger: "bg-destructive/5 ring-destructive/15",
};

export function WorkspacePanel({
  title,
  description,
  action,
  footer,
  children,
  className,
  headerClassName,
  contentClassName,
  tone = "default",
  size = "default",
}: WorkspacePanelProps) {
  return (
    <Card size={size} className={cn("border border-border/60 shadow-sm", toneClassNames[tone], className)}>
      {title || description || action ? (
        <CardHeader className={cn("border-b border-border/50", headerClassName)}>
          {action ? <CardAction>{action}</CardAction> : null}
          {title ? <CardTitle>{title}</CardTitle> : null}
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
      ) : null}
      <CardContent className={cn("pt-4", contentClassName)}>{children}</CardContent>
      {footer ? <CardFooter>{footer}</CardFooter> : null}
    </Card>
  );
}
