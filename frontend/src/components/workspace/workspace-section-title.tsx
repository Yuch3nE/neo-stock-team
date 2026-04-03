import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BadgeVariant } from "@/lib/status";

interface WorkspaceSectionTitleProps {
  title: string;
  description?: string;
  badge?: string;
  badgeVariant?: BadgeVariant;
  action?: ReactNode;
  className?: string;
}

export function WorkspaceSectionTitle({
  title,
  description,
  badge,
  badgeVariant = "outline",
  action,
  className,
}: WorkspaceSectionTitleProps) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="truncate text-base font-medium">{title}</div>
          {badge ? <Badge variant={badgeVariant}>{badge}</Badge> : null}
        </div>
        {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
