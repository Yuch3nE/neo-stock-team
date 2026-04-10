"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MarkdownRenderer } from "./markdown-renderer";
import type { ResultDocResponse } from "@/types/api";

const SOURCE_TYPE_LABELS: Record<string, string> = {
  department: "部门",
  collector: "采集器",
  workflow: "工作流",
};

const DOC_TYPE_LABELS: Record<string, string> = {
  final_result: "最终结果",
  data_attachment: "数据附件",
  markdown: "Markdown",
  json: "JSON",
  table: "表格",
};

interface DataAttachmentViewerProps {
  doc: ResultDocResponse;
  /** source_id → 显示名称 的映射表 */
  sourceNameMap?: Record<string, string>;
}

export function DataAttachmentViewer({ doc, sourceNameMap }: DataAttachmentViewerProps) {
  const content = doc.content;

  function renderContent() {
    switch (doc.doc_type) {
      case "markdown":
      case "final_result":
      case "data_attachment":
        return <MarkdownRenderer content={content} />;
      case "json": {
        let parsed: unknown;
        try {
          parsed = JSON.parse(content);
        } catch {
          parsed = content;
        }
        return <pre className="overflow-auto rounded bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{JSON.stringify(parsed, null, 2)}</pre>;
      }
      case "table":
        // 简单展示 CSV-like 表格
        return (
          <ScrollArea className="max-h-80">
            <pre className="font-mono text-xs whitespace-pre-wrap">{content}</pre>
          </ScrollArea>
        );
      default:
        return <pre className="font-mono text-xs whitespace-pre-wrap">{content}</pre>;
    }
  }

  const sourceName = sourceNameMap?.[doc.source_id] ?? doc.source_id;
  const sourceTypeLabel = SOURCE_TYPE_LABELS[doc.source_type] ?? doc.source_type;
  const docTypeLabel = DOC_TYPE_LABELS[doc.doc_type] ?? doc.doc_type;

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-sm">{doc.title ?? sourceName}</CardTitle>
          <Badge variant="outline" className="text-[10px]">
            {docTypeLabel}
          </Badge>
          <Badge variant="secondary" className="text-[10px]">
            {sourceTypeLabel} · {sourceName}
          </Badge>
        </div>
        {doc.summary && <p className="text-xs text-muted-foreground">{doc.summary}</p>}
      </CardHeader>
      <CardContent>{renderContent()}</CardContent>
    </Card>
  );
}
