import type { ComponentProps } from "react";

type ButtonProps = ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "icon" | "link";
  loading?: boolean;
};

export function Button({ variant = "primary", type = "button", loading, disabled, className = "", ...rest }: ButtonProps) {
  const style = variant === "icon" ? "button-icon button-ghost" : "button-" + variant;
  return (
    <button
      type={type}
      className={["button", style, className].filter(Boolean).join(" ")}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    />
  );
}
