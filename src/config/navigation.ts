import type { Permission } from "@/lib/auth/permissions";

export interface NavItem {
  label: string;
  href: string;
  /** Hidden from roles that lack this permission (still enforced on the server). */
  permission?: Permission;
  /** Highlight for any path under this prefix (defaults to href). */
  match?: string;
}

/** Main sidebar navigation, in order. Icons are mapped in AppSidebar. */
export const MAIN_NAV = [
  { label: "Home", href: "/app" },
  { label: "Publishing", href: "/app/publishing" },
  { label: "Inbox", href: "/app/inbox" },
  { label: "Cases", href: "/app/cases" },
  { label: "Reports", href: "/app/reports" },
  { label: "Listening", href: "/app/listening" },
  { label: "Media", href: "/app/media" },
  {
    label: "Settings",
    href: "/app/settings/general",
    match: "/app/settings",
    permission: "settings.manage",
  },
] as const satisfies readonly NavItem[];

export interface SettingsNavItem extends NavItem {
  permission: Permission;
}

/** Settings sub-navigation. */
export const SETTINGS_NAV = [
  {
    label: "General",
    href: "/app/settings/general",
    permission: "settings.manage",
  },
  { label: "Users", href: "/app/settings/users", permission: "members.manage" },
  {
    label: "Profiles",
    href: "/app/settings/profiles",
    permission: "settings.manage",
  },
  {
    label: "Groups",
    href: "/app/settings/groups",
    permission: "settings.manage",
  },
  { label: "Tags", href: "/app/settings/tags", permission: "settings.manage" },
  {
    label: "Teams",
    href: "/app/settings/teams",
    permission: "settings.manage",
  },
  {
    label: "Queues",
    href: "/app/settings/queues",
    permission: "settings.manage",
  },
  {
    label: "Audit log",
    href: "/app/settings/audit-log",
    permission: "auditLog.view",
  },
  {
    label: "System",
    href: "/app/settings/system",
    permission: "system.manage",
  },
] as const satisfies readonly SettingsNavItem[];

/** True if `pathname` is `href` or below it ("/app" matches only itself). */
export function isActivePath(pathname: string, href: string): boolean {
  if (href === "/app") return pathname === "/app";
  return pathname === href || pathname.startsWith(`${href}/`);
}
