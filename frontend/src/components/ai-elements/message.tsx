"use client";

import * as React from "react";
import { Streamdown } from "streamdown";

import { cn } from "@/lib/utils";

interface MessageProps extends React.HTMLAttributes<HTMLDivElement> {
  from: "user" | "assistant";
}

function Message({ from, className, ...props }: MessageProps) {
  return (
    <div
      data-role={from}
      className={cn("group/message flex", from === "user" ? "justify-end" : "justify-start", className)}
      {...props}
    />
  );
}

function MessageContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "max-w-[92%] rounded-2xl border px-4 py-3 text-sm leading-6 shadow-xs",
        "group-data-[role=user]/message:border-primary/20 group-data-[role=user]/message:bg-primary/10 group-data-[role=user]/message:text-foreground",
        "group-data-[role=assistant]/message:w-full group-data-[role=assistant]/message:border-border/60 group-data-[role=assistant]/message:bg-background group-data-[role=assistant]/message:text-foreground",
        className
      )}
      {...props}
    />
  );
}

interface MessageResponseProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "children"> {
  children?: string;
  isStreaming?: boolean;
}

function MessageResponse({ className, children = "", isStreaming = false, ...props }: MessageResponseProps) {
  return (
    <div
      className={cn(
        "streamdown text-sm leading-6 text-foreground",
        "[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4",
        "[&_blockquote]:border-l-2 [&_blockquote]:border-border [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
        "[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.9em]",
        "[&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:border [&_pre]:border-border/60 [&_pre]:bg-muted/60",
        "[&_pre_code]:bg-transparent [&_pre_code]:px-0 [&_pre_code]:py-0",
        "[&_table]:w-full [&_table]:border-collapse [&_table]:text-sm",
        "[&_td]:border [&_td]:border-border/60 [&_td]:px-3 [&_td]:py-2",
        "[&_th]:border [&_th]:border-border/60 [&_th]:bg-muted/50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left",
        "[&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
        className
      )}
      {...props}
    >
      <Streamdown isAnimating={isStreaming}>{children}</Streamdown>
    </div>
  );
}

export { Message, MessageContent, MessageResponse };
