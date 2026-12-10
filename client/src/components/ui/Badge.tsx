import * as React from "react";
import { cn } from "../../lib/utils";

export type BadgeVariant =
  | "default"
  | "secondary"
  | "accent"
  | "cyan"
  | "info"
  | "success"
  | "warning"
  | "danger"
  | "destructive"
  | "outline";

const variantClasses: Record<BadgeVariant, string> = {
  default: "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
  secondary: "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
  accent: "bg-[var(--accent-soft)] text-indigo-300 dark:text-indigo-300 border-indigo-500/30",
  cyan: "bg-[var(--cyan-soft)] text-[var(--cyan)] border-cyan-500/30",
  info: "bg-[var(--cyan-soft)] text-[var(--cyan)] border-cyan-500/30",
  success: "bg-[var(--success-soft)] text-[var(--success)] border-emerald-500/30",
  warning: "bg-[var(--warning-soft)] text-[var(--warning)] border-amber-500/30",
  danger: "bg-[var(--danger-soft)] text-[var(--danger)] border-red-500/30",
  destructive: "bg-[var(--danger-soft)] text-[var(--danger)] border-red-500/30",
  outline: "bg-transparent text-[var(--text-secondary)] border-[var(--border-strong)]",
};

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & {
  variant?: BadgeVariant;
};

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight whitespace-nowrap",
        variantClasses[variant],
        className
      )}
      {...props}
    />
  );
}
