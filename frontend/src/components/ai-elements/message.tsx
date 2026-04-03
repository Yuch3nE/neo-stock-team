"use client";

import * as React from "react";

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

function MessageResponse({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("break-words whitespace-pre-wrap", className)} {...props} />;
}

export { Message, MessageContent, MessageResponse };
