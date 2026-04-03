"use client";

import * as React from "react";
import { ArrowDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ConversationContextValue {
  scrollToBottom: (behavior?: ScrollBehavior) => void;
  setViewport: (node: HTMLDivElement | null) => void;
  viewport: HTMLDivElement | null;
  showScrollButton: boolean;
}

const ConversationContext = React.createContext<ConversationContextValue | null>(null);

function useConversationContext() {
  const context = React.useContext(ConversationContext);
  if (!context) {
    throw new Error("Conversation 组件必须包裹 ConversationContent 或 ConversationScrollButton 使用");
  }
  return context;
}

function isNearBottom(node: HTMLDivElement) {
  return node.scrollHeight - node.scrollTop - node.clientHeight < 120;
}

const Conversation = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(function Conversation(
  { className, children, ...props },
  ref
) {
  const [viewport, setViewport] = React.useState<HTMLDivElement | null>(null);
  const [showScrollButton, setShowScrollButton] = React.useState(false);

  const scrollToBottom = React.useCallback(
    (behavior: ScrollBehavior = "smooth") => {
      if (!viewport) {
        return;
      }
      viewport.scrollTo({ top: viewport.scrollHeight, behavior });
    },
    [viewport]
  );

  React.useEffect(() => {
    if (!viewport) {
      return;
    }

    const handleScroll = () => {
      setShowScrollButton(!isNearBottom(viewport));
    };

    handleScroll();
    viewport.addEventListener("scroll", handleScroll);
    return () => viewport.removeEventListener("scroll", handleScroll);
  }, [viewport]);

  const contextValue = React.useMemo(
    () => ({
      scrollToBottom,
      setViewport,
      viewport,
      showScrollButton,
    }),
    [scrollToBottom, viewport, showScrollButton]
  );

  return (
    <ConversationContext.Provider value={contextValue}>
      <div ref={ref} className={cn("relative min-h-0 flex-1", className)} {...props}>
        {children}
      </div>
    </ConversationContext.Provider>
  );
});
Conversation.displayName = "Conversation";

function ConversationContent({ className, children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const { setViewport, viewport, scrollToBottom } = useConversationContext();

  React.useEffect(() => {
    if (!viewport) {
      return;
    }

    const shouldStick = isNearBottom(viewport);
    const frameId = window.requestAnimationFrame(() => {
      if (shouldStick) {
        scrollToBottom("smooth");
      }
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [children, viewport, scrollToBottom]);

  return (
    <div ref={setViewport} className={cn("h-full overflow-y-auto rounded-xl border border-border/60 bg-muted/10", className)} {...props}>
      <div className="flex min-h-full flex-col gap-3 p-4">{children}</div>
    </div>
  );
}

interface ConversationEmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  description: string;
  icon?: React.ReactNode;
}

function ConversationEmptyState({ title, description, icon, className, ...props }: ConversationEmptyStateProps) {
  return (
    <div
      className={cn(
        "flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-border/70 bg-background/70 px-6 py-8 text-center",
        className
      )}
      {...props}
    >
      {icon ? <div className="mb-3 flex size-10 items-center justify-center rounded-full border border-border/60 bg-muted/60">{icon}</div> : null}
      <div className="text-sm font-medium text-foreground">{title}</div>
      <div className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">{description}</div>
    </div>
  );
}

function ConversationScrollButton({ className, ...props }: React.ComponentProps<typeof Button>) {
  const { showScrollButton, scrollToBottom } = useConversationContext();

  if (!showScrollButton) {
    return null;
  }

  return (
    <Button
      type="button"
      size="icon-sm"
      variant="outline"
      className={cn("absolute right-4 bottom-4 shadow-sm", className)}
      onClick={() => scrollToBottom("smooth")}
      {...props}
    >
      <ArrowDown className="size-4" />
      <span className="sr-only">滚动到底部</span>
    </Button>
  );
}

export { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton };
