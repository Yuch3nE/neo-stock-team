import { AuthGuard } from "@/components/layout/auth-guard";
import { ErrorBoundary } from "@/components/layout/error-boundary";
import { Sidebar } from "@/components/layout/sidebar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ErrorBoundary>
      <AuthGuard>
        <div className="flex h-screen overflow-hidden bg-background">
          <Sidebar />
          <main className="flex-1 overflow-y-auto bg-muted/20 dark:bg-muted/10">{children}</main>
        </div>
      </AuthGuard>
    </ErrorBoundary>
  );
}
