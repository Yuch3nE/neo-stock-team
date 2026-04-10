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

function MdPre({ children, ...props }: ComponentPropsWithoutRef<"pre">) {
  return (
    <pre className="my-3 overflow-x-auto rounded-lg border border-border bg-[hsl(var(--muted)/0.4)] p-4 text-sm leading-relaxed" {...props}>
      {children}
    </pre>
  );
}

function MdCode({ children, className, ...props }: ComponentPropsWithoutRef<"code">) {
  // 行内代码（无 className 即非高亮代码块）
  if (!className) {
    return (
      <code className="rounded bg-muted px-1.5 py-0.5 text-[0.85em] font-mono text-foreground" {...props}>
        {children}
      </code>
    );
  }
  return (
    <code className={className} {...props}>
      {children}
    </code>
  );
}

function MdBlockquote({ children, ...props }: ComponentPropsWithoutRef<"blockquote">) {
  return (
    <blockquote className="my-3 border-l-4 border-primary/40 pl-4 italic text-muted-foreground" {...props}>
      {children}
    </blockquote>
  );
}

function MdHr(props: ComponentPropsWithoutRef<"hr">) {
  return <hr className="my-6 border-border" {...props} />;
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  return (
    <div
      className={[
        "prose prose-sm dark:prose-invert max-w-none",
        // 消除首个子元素的顶部间距
        "[&>*:first-child]:mt-0",
        // 标题
        "prose-headings:font-semibold prose-headings:tracking-tight",
        "prose-h1:text-xl prose-h1:border-b prose-h1:border-border prose-h1:pb-2 prose-h1:mb-4",
        "prose-h2:text-lg prose-h2:mt-6 prose-h2:mb-3",
        "prose-h3:text-base prose-h3:mt-5 prose-h3:mb-2",
        // 段落 / 列表
        "prose-p:leading-relaxed prose-p:my-2",
        "prose-li:my-0.5",
        // 链接
        "prose-a:text-primary prose-a:underline prose-a:decoration-primary/40 hover:prose-a:decoration-primary",
        // 加粗 / 强调
        "prose-strong:text-foreground",
        className ?? "",
      ].join(" ")}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          table: MdTable,
          thead: MdThead,
          tr: MdTr,
          th: MdTh,
          td: MdTd,
          pre: MdPre,
          code: MdCode,
          blockquote: MdBlockquote,
          hr: MdHr,
          // 禁用 raw HTML 渲染以防 XSS
          html: () => <span className="text-xs text-muted-foreground">[HTML removed]</span>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
