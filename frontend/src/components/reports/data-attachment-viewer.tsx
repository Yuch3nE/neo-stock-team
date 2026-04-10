"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MarkdownRenderer } from "./markdown-renderer";
import type { ResultDocResponse } from "@/types/api";

interface DataAttachmentViewerProps {
  doc: ResultDocResponse;
}

export function DataAttachmentViewer({ doc }: DataAttachmentViewerProps) {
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

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <CardTitle className="text-sm">{doc.title ?? doc.source_id}</CardTitle>
          <Badge variant="outline" className="text-[10px]">
            {doc.doc_type}
          </Badge>
          <Badge variant="secondary" className="text-[10px]">
            {doc.source_type}
          </Badge>
        </div>
        {doc.summary && <p className="text-xs text-muted-foreground">{doc.summary}</p>}
      </CardHeader>
      <CardContent>{renderContent()}</CardContent>
    </Card>
  );
}
