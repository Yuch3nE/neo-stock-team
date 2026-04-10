"use client";

import type { ComponentPropsWithoutRef } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function MdTable({ children, ...props }: ComponentPropsWithoutRef<"table">) {
  return (
    <div className="my-4 w-full overflow-x-auto rounded-lg border border-border">
      <table className="w-full border-collapse text-sm" {...props}>
        {children}
      </table>
    </div>
  );
}

function MdThead({ children, ...props }: ComponentPropsWithoutRef<"thead">) {
  return (
    <thead className="bg-muted/60 text-left text-xs font-semibold text-muted-foreground" {...props}>
      {children}
    </thead>
  );
}

function MdTr({ children, ...props }: ComponentPropsWithoutRef<"tr">) {
  return (
    <tr className="border-b border-border/50 transition-colors even:bg-muted/30 hover:bg-muted/50" {...props}>
      {children}
    </tr>
  );
}

function MdTh({ children, ...props }: ComponentPropsWithoutRef<"th">) {
  return (
    <th className="px-3 py-2 text-left font-semibold whitespace-nowrap" {...props}>
      {children}
    </th>
  );
}

function MdTd({ children, ...props }: ComponentPropsWithoutRef<"td">) {
  return (
    <td className="px-3 py-2" {...props}>
      {children}
    </td>
  );
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  return (
    <div className={`prose prose-sm dark:prose-invert max-w-none ${className ?? ""}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          table: MdTable,
          thead: MdThead,
          tr: MdTr,
          th: MdTh,
          td: MdTd,
          // 禁用 raw HTML 渲染以防 XSS
          html: () => <span className="text-xs text-muted-foreground">[HTML removed]</span>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
