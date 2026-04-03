"use client";

import { Check, ChevronsUpDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { WorkflowResponse } from "@/types/api";

interface WorkflowSelectorProps {
  workflows: WorkflowResponse[];
  value: WorkflowResponse | null;
  onChange: (workflow: WorkflowResponse) => void;
  disabled?: boolean;
  placeholder?: string;
}

export function WorkflowSelector({
  workflows,
  value,
  onChange,
  disabled = false,
  placeholder = "搜索或选择 Workflow...",
}: WorkflowSelectorProps) {
  return (
    <Popover>
      <PopoverTrigger
        disabled={disabled}
        render={<Button variant="outline" className="w-full justify-between font-normal" />}
      >
        <span className={cn("truncate", !value && "text-muted-foreground")}>
          {value?.name ?? placeholder}
        </span>
        <ChevronsUpDown data-icon="inline-end" />
      </PopoverTrigger>
      <PopoverContent className="w-[var(--anchor-width)] p-1.5" align="start">
        <Command>
          <CommandInput placeholder={placeholder} />
          <CommandList>
            <CommandEmpty>没有匹配的 Workflow</CommandEmpty>
            <CommandGroup>
              {workflows.map((workflow) => (
                <CommandItem
                  key={workflow.id}
                  value={`${workflow.name} ${workflow.id}`}
                  data-checked={workflow.id === value?.id}
                  onSelect={() => onChange(workflow)}
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="truncate font-medium">{workflow.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {workflow.steps.length} 个步骤
                    </div>
                  </div>
                  {workflow.id === value?.id ? <Check /> : null}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
