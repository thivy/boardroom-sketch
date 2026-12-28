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
import type { AppShellProps, NavItem } from "@app/features/app-shell/app-shell";
import { ErrorBoundary } from "@app/features/shared/client/error-boundary";

export function Navigation({ title, items }: { title?: string; items: NavItem[] }) {
  const { isMobile, setOpenMobile } = useSidebar();
  if (!items.length) return null;
  return (
    <SidebarGroup className="gap-2 px-3">
      {title && <h2 className="section-label px-2">{title}</h2>}
      <nav aria-label={title ?? "Main"}>
        <SidebarMenu className="gap-1">
          {items.map(({ label, icon: Icon, link, detail, active }) => (
            <SidebarMenuItem key={link.key ?? label}>
              <SidebarMenuButton
                render={link}
                isActive={active}
                title={detail ? `${label} · ${detail}` : label}
                className={cn(
                  "h-10 gap-3 rounded-control px-3 text-[13px] font-medium transition-colors data-[status=active]:bg-sidebar-accent data-[status=active]:text-foreground data-[status=active]:[&_svg]:text-highlight [&_svg]:text-muted-foreground",
                  title && "h-9 font-normal text-muted-foreground",
                  active && "bg-sidebar-accent text-foreground [&_svg]:text-highlight",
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
  account,
  recent,
}: {
  home: AppShellProps["home"];
  navItems: NavItem[];
  live?: ReactNode;
  account?: ReactNode;
  recent: ReactNode;
}) {
  const { isMobile, setOpenMobile } = useSidebar();
  return (
    <Sidebar className="h-dvh border-none">
      <SidebarHeader className="h-14 flex-row items-center pr-4 pl-[calc(1rem+env(titlebar-area-x,0px))] [-webkit-app-region:drag]">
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
      <SidebarContent className="gap-5">
        <ErrorBoundary label="Live recordings">{live}</ErrorBoundary>
        <Navigation items={navItems} />
        <ErrorBoundary label="Recent items">{recent}</ErrorBoundary>
      </SidebarContent>
      {account && (
        <SidebarFooter className="px-3 pb-3">
          <ErrorBoundary label="Settings">{account}</ErrorBoundary>
        </SidebarFooter>
      )}
    </Sidebar>
  );
}
