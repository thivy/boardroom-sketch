import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@app/ui/components/sidebar";
import { cn } from "@app/ui/lib/utils";
import { Mark } from "@app/ui/components/mark";
import { cloneElement, type ReactNode } from "react";
import type { AppShellProps, NavItem } from "./app-shell";
import { ThemeMenuItem } from "./theme-menu";

function Navigation({ title, items }: { title?: string; items: NavItem[] }) {
  const { isMobile, setOpenMobile } = useSidebar();
  if (!items.length) return null;
  return (
    <SidebarGroup className="gap-2 px-3">
      {title && <h2 className="section-label px-2">{title}</h2>}
      <nav aria-label={title ?? "Main"}>
        <SidebarMenu className="gap-0.5">
          {items.map(({ label, icon: Icon, link, detail, active }) => (
            <SidebarMenuItem key={link.key ?? label}>
              <SidebarMenuButton
                render={link}
                isActive={active}
                title={detail ? `${label} · ${detail}` : label}
                className={cn(
                  "h-9 gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors data-[status=active]:bg-foreground/9 data-[status=active]:text-foreground data-[status=active]:[&_svg]:text-highlight [&_svg]:text-muted-foreground",
                  title && "h-8 font-normal text-muted-foreground",
                  active && "bg-foreground/9 text-foreground [&_svg]:text-highlight",
                )}
                onClick={() => isMobile && setOpenMobile(false)}
              >
                <Icon strokeWidth={1.7} /> <span className="flex-1 truncate">{label}</span>
                {detail && (
                  <span className="shrink-0 text-[11px] text-muted-foreground">{detail}</span>
                )}
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      </nav>
    </SidebarGroup>
  );
}

export function AppSidebar({
  home,
  navItems,
  live,
  recent,
}: {
  home: AppShellProps["home"];
  navItems: NavItem[];
  live?: ReactNode;
  recent: NavItem[];
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <Sidebar className="h-dvh border-none">
      <SidebarHeader className="h-14 flex-row items-center px-4 [-webkit-app-region:drag]">
        {cloneElement(
          home,
          {
            "aria-label": "Back to Workspace",
            onClick: () => isMobile && setOpenMobile(false),
            className:
              "flex min-w-0 items-center gap-2 rounded-md text-sm font-semibold tracking-tight [-webkit-app-region:no-drag]",
          },
          <>
            <Mark />
            <span className="truncate">Boardroom Sketch</span>
          </>,
        )}
      </SidebarHeader>
      <SidebarContent className="gap-4">
        {live}
        <Navigation items={navItems} />
        <Navigation title="Recent" items={recent} />
      </SidebarContent>
      <SidebarFooter className="px-1.5 pb-1.5">
        <SidebarMenu>
          <ThemeMenuItem />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
