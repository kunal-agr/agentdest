"use client";

import type { ButtonHTMLAttributes, Ref } from "react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  ref?: Ref<HTMLButtonElement>;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    "bg-lime text-lime-ink hover:bg-lime-hover active:bg-lime-pressed border border-transparent disabled:bg-subtle disabled:text-faint",
  secondary:
    "bg-surface text-ink border border-line hover:bg-raised hover:border-line-strong active:bg-subtle disabled:bg-subtle disabled:text-faint disabled:border-line",
  danger:
    "bg-danger text-danger-ink border border-transparent hover:brightness-95 active:brightness-90 disabled:bg-danger-bg disabled:text-faint",
  ghost:
    "bg-transparent text-muted border border-transparent hover:bg-raised hover:text-ink active:bg-subtle disabled:text-faint",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "min-h-11 px-3 text-xs font-medium rounded-sm gap-1.5 sm:h-9 sm:min-h-0",
  md: "h-10 min-h-[40px] px-4 text-sm font-medium rounded-sm gap-2",
  icon: "h-10 w-10 min-h-[40px] min-w-[40px] rounded-sm p-0",
};

export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  type = "button",
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center whitespace-nowrap transition-[background-color,border-color,color,transform] duration-[var(--duration-fast)] ease-[var(--ease-ui)] disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    />
  );
}
