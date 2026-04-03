"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Building2, GitFork, History, LogOut, Moon, Sun, Cpu, TerminalSquare, LayoutDashboard, PanelsTopLeft, Plug } from "lucide-react";
import { useTheme } from "next-themes";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const navItems = [
  { href: "/", label: "仪表盘", icon: LayoutDashboard },
  { href: "/board", label: "看板", icon: PanelsTopLeft },
  { href: "/workspace", label: "工作空间", icon: TerminalSquare },
  { href: "/models", label: "Model 管理", icon: Cpu },
  { href: "/mcp-servers", label: "MCP 管理", icon: Plug },
  { href: "/agents", label: "Agent 管理", icon: Bot },
  { href: "/departments", label: "Department 管理", icon: Building2 },
  { href: "/workflows", label: "Workflow 管理", icon: GitFork },
  { href: "/runs", label: "运行历史", icon: History },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const { theme, setTheme } = useTheme();

  function handleLogout() {
    fetch("/api/auth/logout", { method: "POST", credentials: "include" }).catch(() => {});
    logout();
    toast.success("已退出登录");
    router.replace("/login");
  }

  return (
    <aside className="flex h-screen w-56 flex-col border-r bg-card">
      {/* Logo */}
      <div className="flex h-14 items-center border-b px-4">
        <Link href="/" className="flex items-center gap-2 font-bold text-primary">
          <GitFork className="h-5 w-5" />
          <span>Neo Stock Team</span>
        </Link>
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 p-2">
        {navItems.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              (href === "/" ? pathname === "/" : pathname.startsWith(href))
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </Link>
        ))}
      </nav>

      {/* User & actions */}
      <div className="space-y-2 border-t p-3">
        {user && (
          <div className="truncate px-1 text-xs text-muted-foreground">
            {user.username}
            <span className="ml-1 text-[10px] uppercase opacity-60">{user.role}</span>
          </div>
        )}
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} title="切换主题">
            <Sun className="h-4 w-4 scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
            <Moon className="absolute h-4 w-4 scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-muted-foreground hover:text-destructive"
            onClick={handleLogout}
            title="退出登录"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </aside>
  );
}
