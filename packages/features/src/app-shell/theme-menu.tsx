"use client";

import { SidebarMenuButton, SidebarMenuItem } from "@app/ui/components/sidebar";
import { MoonIcon, SunIcon } from "lucide-react";
import { useTheme, type Theme } from "../shared/client/theme";

/** A menu item that switches between day and night paper; the choice is kept in local storage. */
export function ThemeMenuItem() {
  const theme = useTheme();
  const next: Theme = theme === "dark" ? "light" : "dark";

  function toggle() {
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Storage can be blocked (private mode); the theme still switches for this visit.
    }
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        onClick={toggle}
        className="h-9 justify-start rounded-full px-3 text-[14px] text-muted-foreground hover:text-foreground"
      >
        {theme === "dark" ? <SunIcon /> : <MoonIcon />}
        <span>{next === "light" ? "Day paper" : "Night paper"}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
