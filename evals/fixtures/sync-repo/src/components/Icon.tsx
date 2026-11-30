export const ICON_NAMES = ["archive", "arrow-left", "arrow-right", "bookmark", "check", "close", "search"] as const;
export type IconName = (typeof ICON_NAMES)[number];

/** One component for every Penpot "Icon / *". Penpot also has "Icon / trash", which is not in this list. */
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} data-icon={name} aria-hidden="true" />;
}
