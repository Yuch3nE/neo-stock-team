import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { BadgeVariant } from "@/lib/status";

interface WorkspaceMetricCardProps {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  badge?: string;
  badgeVariant?: BadgeVariant;
  className?: string;
}

export function WorkspaceMetricCard({
  icon: Icon,
  label,
  value,
  detail,
  badge,
  badgeVariant = "outline",
  className,
}: WorkspaceMetricCardProps) {
  return (
    <Card size="sm" className={cn("border border-border/60 bg-background/80 shadow-none", className)}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <div className="flex size-7 items-center justify-center rounded-lg bg-muted/60">
              <Icon className="size-3.5" />
            </div>
            <span>{label}</span>
          </div>
          {badge ? <Badge variant={badgeVariant}>{badge}</Badge> : null}
        </div>
        <div className="text-lg font-semibold leading-none">{value}</div>
        {detail ? <div className="text-xs text-muted-foreground">{detail}</div> : null}
      </CardContent>
    </Card>
  );
}
