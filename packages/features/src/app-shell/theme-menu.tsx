"use client";

import { SegmentedControl, SegmentedControlItem } from "@app/ui/components/segmented-control";
import { SidebarMenuItem } from "@app/ui/components/sidebar";
import { MoonIcon, SunIcon } from "@app/ui/components/icons";
import { useTheme } from "../shared/client/theme";

export function ThemeMenuItem() {
  const theme = useTheme();

  function selectTheme(next: string | null) {
    if (next !== "dark" && next !== "light") return;
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Storage can be blocked (private mode); the theme still switches for this visit.
    }
  }

  return (
    <SidebarMenuItem className="flex">
      <SegmentedControl
        aria-label="Color theme"
        value={theme}
        onValueChange={selectTheme}
        className="h-9 w-full p-1"
      >
        <SegmentedControlItem value="light" className="flex-1">
          <SunIcon /> Light
        </SegmentedControlItem>
        <SegmentedControlItem value="dark" className="flex-1">
          <MoonIcon /> Dark
        </SegmentedControlItem>
      </SegmentedControl>
    </SidebarMenuItem>
  );
}
