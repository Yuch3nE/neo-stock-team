"use client";

import { ChevronDown, ChevronRight, Plus, Search, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { APIToolResponse, MCPServerResponse, ToolSource } from "@/types/api";

// ─── Public types ─────────────────────────────────────────────────────────────

export interface LocalToolDef {
  name: string;
  label: string;
  description: string;
}

/**
 * 表格行内部表示。父组件通过 toolSourcesToEntries / entriesToToolSources 与 ToolSource[] 互转。
 */
export interface FlatToolEntry {
  id: string;
  kind: "local" | "mcp-all" | "mcp-tool" | "api";
  displayName: string;
  description: string | null;
  localName?: string;
  serverId?: string;
  serverName?: string;
  mcpToolName?: string;
  apiToolId?: string;
  exclusive: boolean;
}

// ─── Conversion utilities ─────────────────────────────────────────────────────

export function toolSourcesToEntries(
  toolSources: ToolSource[] | null | undefined,
  exclusiveSources: ToolSource[] | null | undefined,
  localTools: LocalToolDef[],
  mcpServers: MCPServerResponse[],
  apiTools: APIToolResponse[],
): FlatToolEntry[] {
  const exclusiveLocalNames = new Set<string>();
  const exclusiveApiIds = new Set<string>();
  const exclusiveMcpAllServers = new Set<string>();
  const exclusiveMcpToolMap = new Map<string, Set<string>>();

  for (const src of exclusiveSources ?? []) {
    if (src.type === "local") {
      exclusiveLocalNames.add(src.name);
    } else if (src.type === "api") {
      exclusiveApiIds.add(src.api_tool_id);
    } else if (src.type === "mcp" && src.mcp_server_id) {
      if (!src.tools || src.tools.length === 0) {
        exclusiveMcpAllServers.add(src.mcp_server_id);
      } else {
        const s = exclusiveMcpToolMap.get(src.mcp_server_id) ?? new Set<string>();
        for (const t of src.tools) s.add(t);
        exclusiveMcpToolMap.set(src.mcp_server_id, s);
      }
    }
  }

  const entries: FlatToolEntry[] = [];

  for (const src of toolSources ?? []) {
    if (src.type === "local") {
      const def = localTools.find((t) => t.name === src.name);
      entries.push({
        id: `local:${src.name}`,
        kind: "local",
        displayName: def?.label ?? src.name,
        description: def?.description ?? null,
        localName: src.name,
        exclusive: exclusiveLocalNames.has(src.name),
      });
    } else if (src.type === "mcp" && src.mcp_server_id) {
      const server = mcpServers.find((s) => s.id === src.mcp_server_id);
      if (!src.tools || src.tools.length === 0) {
        entries.push({
          id: `mcp-all:${src.mcp_server_id}`,
          kind: "mcp-all",
          displayName: server?.name ?? src.mcp_server_id,
          description: server?.description ?? null,
          serverId: src.mcp_server_id,
          serverName: server?.name ?? src.mcp_server_id,
          exclusive: exclusiveMcpAllServers.has(src.mcp_server_id),
        });
      } else {
        for (const toolName of src.tools) {
          const tool = server?.discovered_tools?.find((t) => t.name === toolName);
          entries.push({
            id: `mcp-tool:${src.mcp_server_id}:${toolName}`,
            kind: "mcp-tool",
            displayName: toolName,
            description: tool?.description ?? null,
            serverId: src.mcp_server_id,
            serverName: server?.name ?? src.mcp_server_id,
            mcpToolName: toolName,
            exclusive: exclusiveMcpToolMap.get(src.mcp_server_id)?.has(toolName) ?? false,
          });
        }
      }
    } else if (src.type === "api") {
      const def = apiTools.find((t) => t.id === src.api_tool_id);
      entries.push({
        id: `api:${src.api_tool_id}`,
        kind: "api",
        displayName: def?.name ?? src.api_tool_id,
        description: def?.description ?? null,
        apiToolId: src.api_tool_id,
        exclusive: exclusiveApiIds.has(src.api_tool_id),
      });
    }
  }

  return entries;
}

export function entriesToToolSources(entries: FlatToolEntry[]): {
  toolSources: ToolSource[];
  exclusiveSources: ToolSource[];
} {
  const toolSources: ToolSource[] = [];
  const exclusiveSources: ToolSource[] = [];
  const mcpToolsByServer = new Map<string, string[]>();
  const exclusiveMcpToolsByServer = new Map<string, string[]>();

  for (const entry of entries) {
    if (entry.kind === "local") {
      toolSources.push({ type: "local", name: entry.localName! });
      if (entry.exclusive) exclusiveSources.push({ type: "local", name: entry.localName! });
    } else if (entry.kind === "mcp-all") {
      toolSources.push({ type: "mcp", mcp_server_id: entry.serverId! });
      if (entry.exclusive) exclusiveSources.push({ type: "mcp", mcp_server_id: entry.serverId! });
    } else if (entry.kind === "mcp-tool") {
      const prev = mcpToolsByServer.get(entry.serverId!) ?? [];
      prev.push(entry.mcpToolName!);
      mcpToolsByServer.set(entry.serverId!, prev);
      if (entry.exclusive) {
        const prevE = exclusiveMcpToolsByServer.get(entry.serverId!) ?? [];
        prevE.push(entry.mcpToolName!);
        exclusiveMcpToolsByServer.set(entry.serverId!, prevE);
      }
    } else if (entry.kind === "api") {
      toolSources.push({ type: "api", api_tool_id: entry.apiToolId! });
      if (entry.exclusive) exclusiveSources.push({ type: "api", api_tool_id: entry.apiToolId! });
    }
  }

  for (const [serverId, tools] of mcpToolsByServer) {
    toolSources.push({ type: "mcp", mcp_server_id: serverId, tools });
    const excl = exclusiveMcpToolsByServer.get(serverId) ?? [];
    if (excl.length > 0) {
      exclusiveSources.push({ type: "mcp", mcp_server_id: serverId, tools: excl });
    }
  }

  return { toolSources, exclusiveSources };
}

// ─── TypeBadge ───────────────────────────────────────────────────────────────

function TypeBadge({ entry }: { entry: FlatToolEntry }) {
  if (entry.kind === "local") return <Badge variant="secondary">内置</Badge>;
  if (entry.kind === "api") return <Badge variant="secondary">API</Badge>;
  const label = entry.serverName ?? entry.serverId ?? "MCP";
  if (entry.kind === "mcp-all")
    return (
      <Badge variant="outline" className="font-mono text-xs">
        MCP · {label} · 全部
      </Badge>
    );
  return (
    <Badge variant="outline" className="font-mono text-xs">
      MCP · {label}
    </Badge>
  );
}

// ─── Picker dialog ────────────────────────────────────────────────────────────

interface PickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  localTools: LocalToolDef[];
  mcpServers: MCPServerResponse[];
  apiTools: APIToolResponse[];
  currentEntries: FlatToolEntry[];
  onAdd: (entries: FlatToolEntry[]) => void;
}

function ToolPickerDialog({
  open,
  onOpenChange,
  localTools,
  mcpServers,
  apiTools,
  currentEntries,
  onAdd,
}: PickerDialogProps) {
  const [search, setSearch] = useState("");
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [expandedServers, setExpandedServers] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (open) {
      setPendingIds(new Set());
      setSearch("");
      setExpandedServers(new Set());
    }
  }, [open]);

  const existingIds = useMemo(() => new Set(currentEntries.map((e) => e.id)), [currentEntries]);
  const existingMcpAllServers = useMemo(
    () => new Set(currentEntries.filter((e) => e.kind === "mcp-all").map((e) => e.serverId!)),
    [currentEntries],
  );

  function isExisting(id: string) {
    return existingIds.has(id);
  }
  function isPending(id: string) {
    return pendingIds.has(id);
  }

  function togglePending(id: string) {
    setPendingIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
        // Adding mcp-all:X → deselect any mcp-tool:X:* in pending
        if (id.startsWith("mcp-all:")) {
          const sid = id.slice("mcp-all:".length);
          for (const pid of [...next]) {
            if (pid.startsWith(`mcp-tool:${sid}:`)) next.delete(pid);
          }
        }
        // Adding mcp-tool:X:Y → deselect mcp-all:X in pending
        if (id.startsWith("mcp-tool:")) {
          const sid = id.slice("mcp-tool:".length).split(":")[0];
          next.delete(`mcp-all:${sid}`);
        }
      }
      return next;
    });
  }

  const q = search.toLowerCase();

  const filteredLocalTools = useMemo(
    () =>
      localTools.filter(
        (t) =>
          !q ||
          t.label.toLowerCase().includes(q) ||
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q),
      ),
    [localTools, q],
  );

  const filteredMcpServers = useMemo(
    () =>
      mcpServers.filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          (s.description ?? "").toLowerCase().includes(q) ||
          (s.discovered_tools ?? []).some(
            (t) => t.name.toLowerCase().includes(q) || (t.description ?? "").toLowerCase().includes(q),
          ),
      ),
    [mcpServers, q],
  );

  const filteredApiTools = useMemo(
    () =>
      apiTools.filter((t) => !q || t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q)),
    [apiTools, q],
  );

  function buildNewEntries(): FlatToolEntry[] {
    const result: FlatToolEntry[] = [];
    for (const id of pendingIds) {
      if (id.startsWith("local:")) {
        const localName = id.slice("local:".length);
        const def = localTools.find((t) => t.name === localName);
        if (def)
          result.push({
            id,
            kind: "local",
            displayName: def.label,
            description: def.description,
            localName: def.name,
            exclusive: false,
          });
      } else if (id.startsWith("mcp-all:")) {
        const serverId = id.slice("mcp-all:".length);
        const server = mcpServers.find((s) => s.id === serverId);
        result.push({
          id,
          kind: "mcp-all",
          displayName: server?.name ?? serverId,
          description: server?.description ?? null,
          serverId,
          serverName: server?.name ?? serverId,
          exclusive: false,
        });
      } else if (id.startsWith("mcp-tool:")) {
        const rest = id.slice("mcp-tool:".length);
        const colonIdx = rest.indexOf(":");
        const serverId = rest.slice(0, colonIdx);
        const toolName = rest.slice(colonIdx + 1);
        const server = mcpServers.find((s) => s.id === serverId);
        const tool = server?.discovered_tools?.find((t) => t.name === toolName);
        result.push({
          id,
          kind: "mcp-tool",
          displayName: toolName,
          description: tool?.description ?? null,
          serverId,
          serverName: server?.name ?? serverId,
          mcpToolName: toolName,
          exclusive: false,
        });
      } else if (id.startsWith("api:")) {
        const toolId = id.slice("api:".length);
        const def = apiTools.find((t) => t.id === toolId);
        if (def)
          result.push({
            id,
            kind: "api",
            displayName: def.name,
            description: def.description,
            apiToolId: def.id,
            exclusive: false,
          });
      }
    }
    return result;
  }

  const hasLocal = localTools.length > 0;
  const hasMcp = mcpServers.length > 0;
  const hasApi = apiTools.length > 0;
  const defaultTab = hasLocal ? "local" : hasMcp ? "mcp" : "api";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>添加工具</DialogTitle>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="搜索名称或描述…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <Tabs defaultValue={defaultTab}>
          <TabsList>
            {hasLocal && <TabsTrigger value="local">内置工具</TabsTrigger>}
            {hasMcp && <TabsTrigger value="mcp">MCP 工具</TabsTrigger>}
            {hasApi && <TabsTrigger value="api">API 工具</TabsTrigger>}
          </TabsList>

          {hasLocal && (
            <TabsContent value="local">
              <ScrollArea className="h-64">
                <div className="space-y-0.5 p-1">
                  {filteredLocalTools.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted-foreground">无匹配的内置工具</div>
                  ) : (
                    filteredLocalTools.map((tool) => {
                      const id = `local:${tool.name}`;
                      const existing = isExisting(id);
                      return (
                        <label
                          key={tool.name}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-muted/50",
                            existing && "pointer-events-none opacity-50",
                          )}
                        >
                          <Checkbox
                            checked={existing || isPending(id)}
                            disabled={existing}
                            onCheckedChange={() => togglePending(id)}
                            className="mt-0.5"
                          />
                          <div className="space-y-0.5">
                            <div className="text-sm font-medium">{tool.label}</div>
                            <div className="font-mono text-xs text-muted-foreground">{tool.name}</div>
                            <div className="text-xs text-muted-foreground">{tool.description}</div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </TabsContent>
          )}

          {hasMcp && (
            <TabsContent value="mcp">
              <ScrollArea className="h-64">
                <div className="space-y-2 p-1">
                  {filteredMcpServers.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted-foreground">无匹配的 MCP 服务</div>
                  ) : (
                    filteredMcpServers.map((server) => {
                      const allId = `mcp-all:${server.id}`;
                      const serverAllExisting = existingMcpAllServers.has(server.id);
                      const anyToolExisting = currentEntries.some(
                        (e) => e.kind === "mcp-tool" && e.serverId === server.id,
                      );
                      const allPending = isPending(allId);
                      const expanded = expandedServers.has(server.id);
                      const allTools = server.discovered_tools ?? [];
                      const visibleTools = allTools.filter(
                        (t) =>
                          !q ||
                          t.name.toLowerCase().includes(q) ||
                          (t.description ?? "").toLowerCase().includes(q),
                      );

                      return (
                        <div key={server.id} className="rounded-lg border">
                          <div className="flex items-center gap-2 px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedServers((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(server.id)) next.delete(server.id);
                                  else next.add(server.id);
                                  return next;
                                })
                              }
                              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground"
                            >
                              {expanded ? (
                                <ChevronDown className="size-4" />
                              ) : (
                                <ChevronRight className="size-4" />
                              )}
                            </button>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium">{server.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {server.description ?? `${allTools.length} 个工具可用`}
                              </div>
                            </div>
                            <label
                              className={cn(
                                "flex shrink-0 cursor-pointer items-center gap-1.5 rounded px-2 py-0.5 text-xs transition-colors hover:bg-muted",
                                (serverAllExisting || anyToolExisting) && "pointer-events-none opacity-50",
                              )}
                            >
                              <Checkbox
                                checked={serverAllExisting || allPending}
                                disabled={serverAllExisting || anyToolExisting}
                                onCheckedChange={() => togglePending(allId)}
                              />
                              <span>全部</span>
                            </label>
                          </div>

                          {expanded && (
                            <div className="border-t">
                              {visibleTools.length === 0 ? (
                                <div className="px-3 py-2 text-xs text-muted-foreground">
                                  {allTools.length === 0
                                    ? "暂无工具快照，前往 MCP 管理页测试以获取工具列表。"
                                    : "无匹配工具"}
                                </div>
                              ) : (
                                <div className="space-y-0.5 px-3 py-2">
                                  {visibleTools.map((tool) => {
                                    const toolId = `mcp-tool:${server.id}:${tool.name}`;
                                    const toolExisting = isExisting(toolId);
                                    const disabledByAll = serverAllExisting || allPending;
                                    return (
                                      <label
                                        key={tool.name}
                                        className={cn(
                                          "flex cursor-pointer items-start gap-2 rounded px-2 py-1.5 transition-colors hover:bg-muted/50",
                                          (toolExisting || disabledByAll) && "pointer-events-none opacity-50",
                                        )}
                                      >
                                        <Checkbox
                                          checked={toolExisting || disabledByAll || isPending(toolId)}
                                          disabled={toolExisting || disabledByAll}
                                          onCheckedChange={() => togglePending(toolId)}
                                          className="mt-0.5"
                                        />
                                        <div className="space-y-0.5">
                                          <div className="font-mono text-xs font-medium">{tool.name}</div>
                                          {tool.description && (
                                            <div className="text-xs text-muted-foreground">{tool.description}</div>
                                          )}
                                        </div>
                                      </label>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </TabsContent>
          )}

          {hasApi && (
            <TabsContent value="api">
              <ScrollArea className="h-64">
                <div className="space-y-0.5 p-1">
                  {filteredApiTools.length === 0 ? (
                    <div className="py-8 text-center text-sm text-muted-foreground">无匹配的 API 工具</div>
                  ) : (
                    filteredApiTools.map((tool) => {
                      const id = `api:${tool.id}`;
                      const existing = isExisting(id);
                      return (
                        <label
                          key={tool.id}
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 transition-colors hover:bg-muted/50",
                            existing && "pointer-events-none opacity-50",
                          )}
                        >
                          <Checkbox
                            checked={existing || isPending(id)}
                            disabled={existing}
                            onCheckedChange={() => togglePending(id)}
                            className="mt-0.5"
                          />
                          <div className="space-y-0.5">
                            <div className="text-sm font-medium">{tool.name}</div>
                            <div className="font-mono text-xs text-muted-foreground">
                              {tool.method} · {tool.url}
                            </div>
                            <div className="text-xs text-muted-foreground">{tool.description}</div>
                          </div>
                        </label>
                      );
                    })
                  )}
                </div>
              </ScrollArea>
            </TabsContent>
          )}
        </Tabs>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>取消</DialogClose>
          <Button type="button" disabled={pendingIds.size === 0} onClick={() => onAdd(buildNewEntries())}>
            {pendingIds.size > 0 ? `添加 (${pendingIds.size})` : "添加"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface ToolSourceTableProps {
  localTools?: LocalToolDef[];
  mcpServers?: MCPServerResponse[];
  apiTools?: APIToolResponse[];
  value: FlatToolEntry[];
  onChange: (entries: FlatToolEntry[]) => void;
  /** Collector 独占功能：显示独占列，允许逐行标记 */
  showExclusive?: boolean;
}

export function ToolSourceTable({
  localTools = [],
  mcpServers = [],
  apiTools = [],
  value,
  onChange,
  showExclusive = false,
}: ToolSourceTableProps) {
  const [dialogOpen, setDialogOpen] = useState(false);

  function removeEntry(id: string) {
    onChange(value.filter((e) => e.id !== id));
  }

  function toggleExclusive(id: string) {
    onChange(value.map((e) => (e.id === id ? { ...e, exclusive: !e.exclusive } : e)));
  }

  function handleAdd(newEntries: FlatToolEntry[]) {
    onChange([...value, ...newEntries]);
    setDialogOpen(false);
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">
          {value.length > 0 ? `已添加 ${value.length} 个工具` : "暂未添加工具"}
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => setDialogOpen(true)}>
          <Plus className="size-3.5" />
          添加工具
        </Button>
      </div>

      {value.length > 0 ? (
        <div className="overflow-hidden rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>工具名称</TableHead>
                <TableHead>描述</TableHead>
                <TableHead>来源</TableHead>
                {showExclusive && (
                  <TableHead className="w-16 text-center" title="Collector 独占：开启后下游节点无法调用该工具">
                    独占
                  </TableHead>
                )}
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {value.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="font-medium">{entry.displayName}</TableCell>
                  <TableCell className="max-w-52 truncate text-muted-foreground">
                    {entry.description ?? "—"}
                  </TableCell>
                  <TableCell>
                    <TypeBadge entry={entry} />
                  </TableCell>
                  {showExclusive && (
                    <TableCell className="text-center">
                      <Checkbox
                        checked={entry.exclusive}
                        onCheckedChange={() => toggleExclusive(entry.id)}
                        title={entry.exclusive ? "已独占，下游节点不可使用" : "点击设为 Collector 独占"}
                      />
                    </TableCell>
                  )}
                  <TableCell>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => removeEntry(entry.id)}
                    >
                      <Trash2 className="size-3.5 text-muted-foreground" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-10 text-center">
          <p className="text-sm text-muted-foreground">暂未添加任何工具</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(true)}>
            <Plus className="size-3.5" />
            添加工具
          </Button>
        </div>
      )}

      <ToolPickerDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        localTools={localTools}
        mcpServers={mcpServers}
        apiTools={apiTools}
        currentEntries={value}
        onAdd={handleAdd}
      />
    </div>
  );
}
