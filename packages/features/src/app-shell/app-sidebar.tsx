import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@app/ui/components/sidebar";
import type { ReactNode } from "react";
import { Underline } from "../shared/client/sketch/scribble";
import type { NavItem } from "./app-shell";
import { ThemeMenuItem } from "./theme-menu";

export function AppSidebar({
  navItems,
  live,
  account,
}: {
  navItems: NavItem[];
  live?: ReactNode;
  account?: ReactNode;
}) {
  const { isMobile, setOpenMobile } = useSidebar();

  return (
    <Sidebar className="border-r bg-transparent [&_[data-slot=sidebar-inner]]:bg-transparent">
      <SidebarHeader className="px-5 pt-5 pb-3">
        <span className="w-fit">
          <span className="font-ink text-[21px] leading-none font-medium text-ink">Boardroom</span>{" "}
          <span className="font-pencil text-[25px] leading-none">Sketch</span>
          <Underline seed="brand" className="mt-0.5 h-1.5 opacity-70" />
        </span>
      </SidebarHeader>
      <SidebarContent>
        {live}
        <SidebarGroup className="px-3">
          <SidebarGroupContent>
            <nav aria-label="Main">
              <SidebarMenu>
                {navItems.map(({ label, icon: Icon, link }) => (
                  <SidebarMenuItem key={label}>
                    <SidebarMenuButton
                      render={link}
                      className="h-9 rounded-full px-3 text-[14px] text-muted-foreground hover:text-foreground data-[status=active]:bg-secondary data-[status=active]:font-medium data-[status=active]:text-foreground"
                      onClick={() => isMobile && setOpenMobile(false)}
                    >
                      <Icon />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </nav>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="px-3 pb-4">
        <SidebarMenu>
          <ThemeMenuItem />
        </SidebarMenu>
        {account}
      </SidebarFooter>
    </Sidebar>
  );
}
