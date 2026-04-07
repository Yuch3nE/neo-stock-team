"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Building2, Cpu, DatabaseZap, GitFork, History, LayoutDashboard, LogOut, Moon, PanelsTopLeft, Plug, Sun, TerminalSquare, Wrench } from "lucide-react";
import { useTheme } from "next-themes";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
};

type NavSection = {
  title: string;
  items: NavItem[];
};

const navSections: NavSection[] = [
  {
    title: "工作台",
    items: [
      { href: "/", label: "总览", icon: LayoutDashboard },
      { href: "/board", label: "实时看板", icon: PanelsTopLeft },
      { href: "/workspace", label: "工作空间", icon: TerminalSquare },
    ],
  },
  {
    title: "配置中心",
    items: [
      { href: "/agents", label: "助手", icon: Bot },
      { href: "/collectors", label: "Collectors", icon: DatabaseZap },
      { href: "/departments", label: "协作小组", icon: Building2 },
      { href: "/workflows", label: "流程", icon: GitFork },
      { href: "/models", label: "模型", icon: Cpu },
      { href: "/mcp-servers", label: "工具服务", icon: Plug },
      { href: "/api-tools", label: "API 工具", icon: Wrench },
    ],
  },
  {
    title: "运行记录",
    items: [{ href: "/runs", label: "运行历史", icon: History }],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const { theme, setTheme } = useTheme();

  function isActivePath(href: string) {
    return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
  }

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
      <nav className="flex-1 overflow-y-auto p-2">
        <div className="space-y-4">
          {navSections.map((section) => (
            <section key={section.title} className="space-y-0.5">
              <div className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">
                {section.title}
              </div>
              {section.items.map(({ href, label, icon: Icon }) => {
                const active = isActivePath(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors",
                      active
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-foreground/80 hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
                    {label}
                  </Link>
                );
              })}
            </section>
          ))}
        </div>
      </nav>

      {/* User & actions */}
      <div className="space-y-1.5 border-t p-3">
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
