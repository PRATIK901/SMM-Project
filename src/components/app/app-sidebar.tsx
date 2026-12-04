"use client";

import {
  BarChart3Icon,
  BriefcaseIcon,
  EarIcon,
  HomeIcon,
  ImageIcon,
  InboxIcon,
  type LucideIcon,
  SendIcon,
  SettingsIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { APP_NAME, LOGO_PATH } from "@/config/brand";
import { isActivePath, MAIN_NAV } from "@/config/navigation";
import { can } from "@/lib/auth/permissions";
import type { Role } from "@/lib/auth/roles";

const ICONS: Record<(typeof MAIN_NAV)[number]["href"], LucideIcon> = {
  "/app": HomeIcon,
  "/app/publishing": SendIcon,
  "/app/inbox": InboxIcon,
  "/app/cases": BriefcaseIcon,
  "/app/reports": BarChart3Icon,
  "/app/listening": EarIcon,
  "/app/media": ImageIcon,
  "/app/settings/general": SettingsIcon,
};

export function AppSidebar({ role }: { role: Role }) {
  const pathname = usePathname();
  const { isMobile, setOpenMobile } = useSidebar();
  const items = MAIN_NAV.filter(
    (item) => !("permission" in item) || can(role, item.permission),
  );

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={<Link href="/app" />}
              tooltip={APP_NAME}
            >
              <Image src={LOGO_PATH} alt="" width={24} height={24} />
              <span className="font-semibold">{APP_NAME}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <nav aria-label="Main">
              <SidebarMenu>
                {items.map((item) => {
                  const Icon = ICONS[item.href];
                  const active = isActivePath(
                    pathname,
                    "match" in item ? item.match : item.href,
                  );
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton
                        isActive={active}
                        tooltip={item.label}
                        render={
                          <Link
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            onClick={() => {
                              if (isMobile) setOpenMobile(false);
                            }}
                          />
                        }
                      >
                        <Icon aria-hidden="true" />
                        <span>{item.label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      {/* Mouse-only edge toggle; the top-bar button is the accessible one. */}
      <SidebarRail aria-hidden="true" />
    </Sidebar>
  );
}
