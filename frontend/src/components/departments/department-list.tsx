"use client";

import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useDepartments, useDeleteDepartment } from "@/hooks/use-departments";
import { toast } from "sonner";

export function DepartmentList() {
  const { data: departments, isLoading } = useDepartments();
  const deleteDept = useDeleteDepartment();

  async function handleDelete(id: string, name: string) {
    if (!confirm(`确认删除 Department「${name}」？`)) return;
    try {
      await deleteDept.mutateAsync(id);
      toast.success("删除成功");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "删除失败");
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }

  if (!departments?.length) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        暂无 Department，
        <Link href="/departments/new" className="text-primary hover:underline">
          创建第一个
        </Link>
      </div>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>名称</TableHead>
          <TableHead>工作模式</TableHead>
          <TableHead>成员数</TableHead>
          <TableHead>目标</TableHead>
          <TableHead className="text-right">操作</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {departments.map((dept) => (
          <TableRow key={dept.id}>
            <TableCell className="font-medium">{dept.name}</TableCell>
            <TableCell>
              <Badge variant={dept.work_mode === "debate" ? "destructive" : "secondary"}>
                {dept.work_mode}
              </Badge>
            </TableCell>
            <TableCell>{dept.member_agent_ids.length}</TableCell>
            <TableCell className="text-muted-foreground max-w-xs truncate">
              {dept.objective ?? "—"}
            </TableCell>
            <TableCell className="text-right space-x-1">
              <Link href={`/departments/${dept.id}/edit`}>
                <Button size="icon" variant="ghost" className="h-8 w-8">
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </Link>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 text-destructive hover:text-destructive"
                onClick={() => handleDelete(dept.id, dept.name)}
                disabled={deleteDept.isPending}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
