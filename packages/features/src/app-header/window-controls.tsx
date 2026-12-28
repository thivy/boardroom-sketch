import { Button } from "@app/ui/components/button";
import { MinusIcon, SquareIcon, XIcon } from "@app/ui/components/icons";
import { useSyncExternalStore } from "react";
import { desktop } from "@app/features/shared/client/desktop";

const noSubscription = () => () => {};

const buttons = [
  { label: "Minimize", icon: MinusIcon, run: () => desktop()?.window.minimize() },
  { label: "Maximize", icon: SquareIcon, run: () => desktop()?.window.toggleMaximize() },
  { label: "Close", icon: XIcon, run: () => desktop()?.window.close() },
];

/**
 * Minimize, maximize and close for the desktop app, whose window has no native title bar. Nothing
 * renders in a browser, where the browser has its own.
 */
export function WindowControls() {
  const desktop = useSyncExternalStore(
    noSubscription,
    () => window.boardroomSketch !== undefined,
    () => false,
  );
  if (!desktop) return null;

  return (
    <div className="ml-auto flex items-center [-webkit-app-region:no-drag]">
      {buttons.map(({ label, icon: Icon, run }) => (
        <Button
          key={label}
          variant="ghost"
          size="icon"
          aria-label={label}
          onClick={() => void run()}
          className="rounded-md text-muted-foreground last:hover:bg-destructive/15 last:hover:text-destructive"
        >
          <Icon className="size-3.5" />
        </Button>
      ))}
    </div>
  );
}
