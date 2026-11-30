/** Exists only in code. */
export function Badge({ tone = "neutral", children }: { tone?: "neutral" | "success" | "error"; children?: React.ReactNode }) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}
