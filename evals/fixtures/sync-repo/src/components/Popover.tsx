/** NOT the Penpot "Tooltip": a click-triggered panel. A sync that pairs the two is guessing. */
export function Popover({ open, children }: { open: boolean; children?: React.ReactNode }) {
  return open ? <div role="dialog" className="popover">{children}</div> : null;
}
