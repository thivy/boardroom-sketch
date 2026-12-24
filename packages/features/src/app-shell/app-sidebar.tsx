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
import { FolderIcon, LayersIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { NavItem } from "./app-shell";
import { ThemeMenuItem } from "./theme-menu";

function Navigation({ title, items }: { title?: string; items: NavItem[] }) {
  const { isMobile, setOpenMobile } = useSidebar();
  if (!items.length) return null;
  return (
    <SidebarGroup className="gap-2 px-3">
      {title && <h2 className="section-label px-2">{title}</h2>}
      <nav aria-label={title ?? "Main"}>
        <SidebarMenu className="gap-0.5">
          {items.map(({ label, icon: Icon, link, detail }) => (
            <SidebarMenuItem key={link.key ?? label}>
              <SidebarMenuButton
                render={link}
                title={detail ? `${label} · ${detail}` : label}
                className={cn(
                  "h-9 gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors data-[status=active]:bg-foreground/9 data-[status=active]:text-foreground data-[status=active]:[&_svg]:text-highlight [&_svg]:text-muted-foreground",
                  title && "h-8 font-normal text-muted-foreground",
                  Icon === FolderIcon && "[&_svg]:fill-highlight/15 [&_svg]:text-highlight",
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
  navItems,
  live,
  shortcuts,
  recent,
}: {
  navItems: NavItem[];
  live?: ReactNode;
  shortcuts: NavItem[];
  recent: NavItem[];
}) {
  return (
    <Sidebar className="top-12 h-[calc(100dvh-3rem)] border-none">
      <SidebarHeader className="flex-row items-center gap-2.5 px-5 pt-3 pb-4">
        <span className="grid size-7 place-items-center rounded-lg bg-gradient-to-br from-[#c1deff] to-[#97a2ec] text-[#243462] shadow-control">
          <LayersIcon className="size-4" />
        </span>
        <span className="truncate text-sm font-semibold tracking-tight">Boardroom Sketch</span>
      </SidebarHeader>
      <SidebarContent className="gap-4">
        {live}
        <Navigation items={navItems} />
        <Navigation title="Workspace shortcuts" items={shortcuts} />
        <Navigation title="Recent" items={recent} />
      </SidebarContent>
      <SidebarFooter className="px-4 pb-3">
        <SidebarMenu>
          <ThemeMenuItem />
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
