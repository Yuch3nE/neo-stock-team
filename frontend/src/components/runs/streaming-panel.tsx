"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Swords } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { WorkspaceEmptyState } from "@/components/workspace/workspace-empty-state";
import { useRunStore } from "@/stores/run-store";
import { runStatusLabel, runStatusVariant } from "@/lib/status";
import { MarkdownRenderer } from "@/components/reports/markdown-renderer";
import { getWorkspaceStatusMeta } from "@/lib/workspace-status";
import { DebateTimeline } from "@/components/board/debate-timeline";
import { extractDebateMessages } from "@/lib/debate-messages";

interface StreamingPanelProps {
  departmentId: string;
  stepId?: string;
  title?: string;
  workMode?: string | null;
}

export function StreamingPanel({ departmentId, stepId, title, workMode }: StreamingPanelProps) {
  const delta = useRunStore((s) => s.streamingDeltas[departmentId] ?? "");
  const isStreaming = useRunStore((s) => s.streamingActive[departmentId] ?? false);
  const stepStatus = useRunStore((s) => (stepId ? s.stepStatuses[stepId] : null));
  const events = useRunStore((s) => s.events);
  const scrollRef = useRef<HTMLDivElement>(null);
  const statusMeta = getWorkspaceStatusMeta(stepStatus);
  const [debateOpen, setDebateOpen] = useState(false);

  const debateExtraction = useMemo(() => {
    if (workMode !== "debate") return { messages: [], fullTranscript: null, hasFullContent: false };
    return extractDebateMessages(events, departmentId);
  }, [workMode, events, departmentId]);

  const hasDebate = workMode === "debate" && (debateExtraction.messages.length > 0 || !!debateExtraction.fullTranscript);

  // 自动滚动到底部：直接操作 ScrollArea viewport
  useEffect(() => {
    const viewport = scrollRef.current?.querySelector<HTMLElement>("[data-slot='scroll-area-viewport']");
    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [delta]);

  return (
    <div className="flex h-full flex-col rounded-lg border">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-muted/40 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium">{title ?? departmentId}</span>
          {isStreaming && <Loader2 className={statusMeta.accentClassName + " h-3 w-3 animate-spin"} />}
        </div>
        <div className="flex items-center gap-2">
          {hasDebate ? (
            <Button variant="outline" size="sm" className="h-6 gap-1 px-2 text-[10px]" onClick={() => setDebateOpen(true)}>
              <Swords className="h-3 w-3" />
              查看辩论
            </Button>
          ) : null}
          <Badge variant={stepStatus ? runStatusVariant(stepStatus) : "outline"} className="text-[10px]">
            {stepStatus ? runStatusLabel(stepStatus) : "等待中"}
          </Badge>
        </div>
      </div>
      <div ref={scrollRef} className="flex-1 overflow-hidden">
        <ScrollArea className="h-full p-3">
        {delta ? (
          <div>
            <MarkdownRenderer content={delta} className="text-xs" />
          </div>
        ) : (
          <WorkspaceEmptyState
            icon={statusMeta.icon}
            title="等待输出"
            description="执行开始后，该部门的流式输出会实时显示在这里。"
            className="min-h-[180px] border-0 bg-transparent px-0 py-6"
          />
        )}
      </ScrollArea>
      </div>

      {hasDebate ? (
        <Dialog open={debateOpen} onOpenChange={setDebateOpen}>
          <DialogContent className="max-h-[90vh] sm:max-w-[85vw] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{title ?? departmentId} — 辩论过程</DialogTitle>
            </DialogHeader>
            {debateExtraction.hasFullContent && debateExtraction.messages.length > 0 ? (
              <DebateTimeline messages={debateExtraction.messages} />
            ) : debateExtraction.fullTranscript ? (
              <MarkdownRenderer content={debateExtraction.fullTranscript} />
            ) : debateExtraction.messages.length > 0 ? (
              <DebateTimeline messages={debateExtraction.messages} />
            ) : null}
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
