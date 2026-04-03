"use client";

import * as React from "react";

import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const ModelSelector = Dialog;
const ModelSelectorTrigger = DialogTrigger;

function ModelSelectorContent({
  title = "选择模型",
  className,
  children,
  ...props
}: React.ComponentProps<typeof DialogContent> & {
  title?: React.ReactNode;
}) {
  return (
    <DialogContent className={cn("overflow-hidden p-1.5 sm:max-w-md", className)} showCloseButton={false} {...props}>
      <DialogHeader className="sr-only">
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      {children}
    </DialogContent>
  );
}

function ModelSelectorContentBody({ className, ...props }: React.ComponentProps<typeof Command>) {
  return <Command className={cn("rounded-lg border border-border/60 bg-background", className)} {...props} />;
}

const ModelSelectorDialog = CommandDialog;
const ModelSelectorInput = CommandInput;
const ModelSelectorList = CommandList;
const ModelSelectorEmpty = CommandEmpty;
const ModelSelectorGroup = CommandGroup;
const ModelSelectorItem = CommandItem;
const ModelSelectorShortcut = CommandShortcut;
const ModelSelectorSeparator = CommandSeparator;

function ModelSelectorName({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("truncate", className)} {...props} />;
}

function ModelSelectorLogo({ className, ...props }: React.ComponentProps<"span">) {
  return <span className={cn("hidden", className)} aria-hidden="true" {...props} />;
}

function ModelSelectorLogoGroup({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("hidden", className)} aria-hidden="true" {...props} />;
}

export {
  ModelSelector,
  ModelSelectorContent,
  ModelSelectorContentBody,
  ModelSelectorDialog,
  ModelSelectorEmpty,
  ModelSelectorGroup,
  ModelSelectorInput,
  ModelSelectorItem,
  ModelSelectorList,
  ModelSelectorLogo,
  ModelSelectorLogoGroup,
  ModelSelectorName,
  ModelSelectorSeparator,
  ModelSelectorShortcut,
  ModelSelectorTrigger,
};
