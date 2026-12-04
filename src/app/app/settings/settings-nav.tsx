"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { isActivePath, SETTINGS_NAV } from "@/config/navigation";
import { can } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";

export function SettingsNav({ role }: { role: Role }) {
  const pathname = usePathname();
  const items = SETTINGS_NAV.filter((item) => can(role, item.permission));
  return (
    <nav aria-label="Settings" className="-mx-1 overflow-x-auto">
      <ul className="flex gap-1 border-b">
        {items.map((item) => {
          const active = isActivePath(pathname, item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "-mb-px inline-block border-b-2 px-3 py-2 text-sm whitespace-nowrap transition-colors",
                  active
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
