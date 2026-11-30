import type { ButtonHTMLAttributes } from "react";

type Size = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: Size;
  intent?: "primary" | "secondary";
}

/** Penpot draws Small / Medium / Large; code stops at md. `disabled` comes from the native attributes. */
export function Button({ size = "md", intent = "primary", children, ...rest }: ButtonProps) {
  return (
    <button className={`btn btn--${size} btn--${intent}`} {...rest}>
      {children}
    </button>
  );
}
