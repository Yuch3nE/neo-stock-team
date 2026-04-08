import { clsx, type ClassValue } from "clsx";
import { toast } from "sonner";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 统一的错误 toast：从 Error / string / unknown 提取信息 */
export function showErrorToast(err: unknown, fallback = "操作失败") {
  const message = err instanceof Error ? err.message : typeof err === "string" ? err : fallback;
  toast.error(message);
}
