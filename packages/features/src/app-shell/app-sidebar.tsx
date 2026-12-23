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
import { AudioLinesIcon } from "lucide-react";
import type { ReactNode } from "react";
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
    <Sidebar>
      <SidebarHeader className="flex-row items-center gap-3 px-5 pt-5 pb-6">
        <span className="grid size-8 place-items-center rounded-control bg-primary text-primary-foreground shadow-action">
          <AudioLinesIcon aria-hidden="true" className="size-5" />
        </span>
        <span className="text-base font-semibold tracking-tight">Boardroom Sketch</span>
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
                      className="h-10 gap-3 rounded-control px-3 text-sm text-muted-foreground transition-[color,background-color,box-shadow] hover:text-foreground data-[status=active]:bg-card data-[status=active]:font-medium data-[status=active]:text-foreground data-[status=active]:shadow-control data-[status=active]:[&_svg]:text-highlight"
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
