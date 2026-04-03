import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BadgeVariant } from "@/lib/status";

interface WorkspaceShellProps {
  title: string;
  description?: string;
  badge?: string;
  badgeVariant?: BadgeVariant;
  actions?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function WorkspaceShell({ title, description, badge, badgeVariant = "outline", actions, meta, children, className }: WorkspaceShellProps) {
  return (
    <div className={cn("flex flex-col gap-6 p-6 lg:p-8", className)}>
      <div className="flex flex-col gap-3">
        {badge ? (
          <Badge variant={badgeVariant} className="w-fit">
            {badge}
          </Badge>
        ) : null}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
            {description ? <p className="max-w-3xl text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions || meta ? (
            <div className="flex flex-col items-start gap-3 xl:items-end">
              {actions}
              {meta}
            </div>
          ) : null}
        </div>
      </div>
      {children}
    </div>
  );
}
