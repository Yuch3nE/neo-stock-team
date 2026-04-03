"use client";

import * as React from "react";
import { ArrowUp, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface PromptInputMessage {
  text: string;
}

type PromptInputStatus = "ready" | "submitted" | "streaming" | "error";

interface PromptInputProps extends Omit<React.FormHTMLAttributes<HTMLFormElement>, "onSubmit"> {
  onSubmit?: (message: PromptInputMessage) => void;
}

function PromptInput({ className, children, onSubmit, ...props }: PromptInputProps) {
  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const text = String(formData.get("prompt") ?? "");
    onSubmit?.({ text });
  }

  return (
    <form className={cn("rounded-xl border border-border/60 bg-background", className)} onSubmit={handleSubmit} {...props}>
      {children}
    </form>
  );
}

function PromptInputBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-3 pt-3", className)} {...props} />;
}

function PromptInputFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex items-center justify-between gap-3 border-t border-border/50 px-3 py-3", className)} {...props} />;
}

function PromptInputTools({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex min-w-0 items-center gap-2", className)} {...props} />;
}

const PromptInputTextarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<"textarea">>(
  ({ className, onInput, onKeyDown, ...props }, forwardedRef) => {
    const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

    function setRefs(node: HTMLTextAreaElement | null) {
      textareaRef.current = node;

      if (typeof forwardedRef === "function") {
        forwardedRef(node);
        return;
      }
      if (forwardedRef) {
        forwardedRef.current = node;
      }
    }

    function syncHeight(target: HTMLTextAreaElement) {
      target.style.height = "0px";
      target.style.height = `${Math.min(target.scrollHeight, 240)}px`;
    }

    React.useEffect(() => {
      if (!textareaRef.current) {
        return;
      }
      syncHeight(textareaRef.current);
    }, [props.value]);

    return (
      <textarea
        data-slot="prompt-input-textarea"
        name={props.name ?? "prompt"}
        ref={setRefs}
        className={cn(
          "flex min-h-[120px] w-full resize-none border-0 bg-transparent px-0 py-0 text-sm leading-6 outline-none placeholder:text-muted-foreground",
          className
        )}
        onInput={(event) => {
          syncHeight(event.currentTarget);
          onInput?.(event);
        }}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.defaultPrevented) {
            return;
          }
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        {...props}
      />
    );
  }
);

PromptInputTextarea.displayName = "PromptInputTextarea";

interface PromptInputSubmitProps extends Omit<React.ComponentProps<typeof Button>, "type"> {
  status?: PromptInputStatus;
}

function PromptInputSubmit({ className, children, disabled, status = "ready", ...props }: PromptInputSubmitProps) {
  const isBusy = status === "submitted" || status === "streaming";

  return (
    <Button type="submit" size="sm" className={cn("shrink-0", className)} disabled={disabled || isBusy} {...props}>
      {isBusy ? <LoaderCircle data-icon="inline-start" className="animate-spin" /> : <ArrowUp data-icon="inline-start" className="size-3.5" />}
      {children ?? (isBusy ? "生成中" : "发送")}
    </Button>
  );
}

const PromptInputSelect = Select;

function PromptInputSelectTrigger({ className, ...props }: React.ComponentProps<typeof SelectTrigger>) {
  return <SelectTrigger size="sm" className={cn("min-w-32 max-w-44 border-border/60 bg-muted/40", className)} {...props} />;
}

function PromptInputSelectValue(props: React.ComponentProps<typeof SelectValue>) {
  return <SelectValue {...props} />;
}

function PromptInputSelectContent(props: React.ComponentProps<typeof SelectContent>) {
  return <SelectContent align="start" {...props} />;
}

function PromptInputSelectItem(props: React.ComponentProps<typeof SelectItem>) {
  return <SelectItem {...props} />;
}

export {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  PromptInputSelect,
  PromptInputSelectContent,
  PromptInputSelectItem,
  PromptInputSelectTrigger,
  PromptInputSelectValue,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
};
