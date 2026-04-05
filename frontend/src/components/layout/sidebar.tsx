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
  description: string;
  icon: typeof LayoutDashboard;
};

type NavSection = {
  title: string;
  description: string;
  items: NavItem[];
};

const navSections: NavSection[] = [
  {
    title: "工作台",
    description: "从这里开始运行任务和查看过程",
    items: [
      { href: "/", label: "总览", description: "查看资源概览与最近动态", icon: LayoutDashboard },
      { href: "/board", label: "实时看板", description: "实时观察流程推进与协作输出", icon: PanelsTopLeft },
      { href: "/workspace", label: "工作空间", description: "选择流程并发起一次新任务", icon: TerminalSquare },
    ],
  },
  {
    title: "配置中心",
    description: "配置助手、流程和可用工具",
    items: [
      { href: "/agents", label: "助手", description: "设置不同角色的回答方式和能力", icon: Bot },
      { href: "/collectors", label: "Collectors", description: "管理前置数据采集器和专属工具", icon: DatabaseZap },
      { href: "/departments", label: "协作小组", description: "把多个助手组织成协作单元", icon: Building2 },
      { href: "/workflows", label: "流程", description: "编排任务步骤与执行顺序", icon: GitFork },
      { href: "/models", label: "模型", description: "管理可用的大模型配置", icon: Cpu },
      { href: "/mcp-servers", label: "工具服务", description: "接入外部工具和数据能力", icon: Plug },
      { href: "/api-tools", label: "API 工具", description: "把 HTTP API 包装成可复用工具", icon: Wrench },
    ],
  },
  {
    title: "运行记录",
    description: "回看每次执行结果",
    items: [{ href: "/runs", label: "运行历史", description: "查看每次执行的状态、输入和输出", icon: History }],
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
    <aside className="flex h-screen w-72 flex-col border-r bg-card">
      {/* Logo */}
      <div className="flex h-14 items-center border-b px-4">
        <Link href="/" className="flex items-center gap-2 font-bold text-primary">
          <GitFork className="h-5 w-5" />
          <span>Neo Stock Team</span>
        </Link>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto p-3">
        <div className="space-y-5">
          {navSections.map((section) => (
            <section key={section.title} className="space-y-2">
              <div className="px-2">
                <div className="text-xs font-semibold tracking-wide text-muted-foreground">{section.title}</div>
                <div className="mt-1 text-[11px] leading-4 text-muted-foreground">{section.description}</div>
              </div>
              <div className="space-y-1">
                {section.items.map(({ href, label, description, icon: Icon }) => {
                  const active = isActivePath(href);

                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors",
                        active ? "bg-primary/10 text-primary" : "text-foreground hover:bg-accent"
                      )}
                    >
                      <div
                        className={cn(
                          "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border",
                          active
                            ? "border-primary/20 bg-primary/10 text-primary"
                            : "border-transparent bg-muted/40 text-muted-foreground group-hover:border-border group-hover:bg-background group-hover:text-foreground"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium">{label}</div>
                        <div className={cn("mt-0.5 text-xs leading-5", active ? "text-primary/80" : "text-muted-foreground")}>{description}</div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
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
