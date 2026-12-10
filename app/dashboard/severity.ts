import type { Severity } from "@/lib/reconcile/types";

export const SEVERITY_COLOR: Record<Severity, string> = {
  high: "#dc2626",
  medium: "#d97706",
  low: "#2563eb",
  info: "#9ca3af",
};

export const SEVERITY_BADGE: Record<Severity, string> = {
  high: "bg-red-100 text-red-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-blue-100 text-blue-800",
  info: "bg-gray-100 text-gray-700",
};