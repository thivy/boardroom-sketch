import { Button, buttonVariants } from "@app/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@app/ui/components/dialog";
import { cn } from "@app/ui/lib/utils";
import { LoaderCircleIcon, MicIcon, PlayIcon, SquarePenIcon, XIcon } from "lucide-react";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { createStore } from "../../shared/client/create-store";

type Link = ReactElement<Record<string, unknown>>;
const capture = createStore({ open: false });

export function Begin({
  record,
  sample,
  onThink,
  opening,
  children,
  error,
}: {
  record: Link;
  sample: Link;
  onThink: () => void;
  opening: boolean;
  children: ReactNode;
  error?: string;
}) {
  const open = capture.useStore((state) => state.open);
  return (
    <Dialog open={open} onOpenChange={(open) => capture.set({ open })}>
      <section className="relative flex shrink-0 flex-col justify-end gap-6 bg-card px-5 pt-14 pb-8 sm:px-9 lg:px-12">
        <div className="flex flex-col items-start gap-5">
          <h1 className="text-[34px] leading-tight font-semibold tracking-[-0.045em]">Workspace</h1>
          <nav aria-label="Capture" className="flex flex-wrap gap-2.5">
            {cloneElement(
              record,
              {
                className: cn(buttonVariants({ size: "lg" })),
              },
              <>
                <span className="me-1 size-2.5 rounded-full bg-[#ee5361] ring-2 ring-[#ee5361]/20" />
                Record a meeting
              </>,
            )}
            <Button size="lg" variant="secondary" onClick={onThink} disabled={opening}>
              {opening ? <LoaderCircleIcon className="animate-spin" /> : <MicIcon />} Think aloud
            </Button>
            <DialogTrigger
              render={
                <Button size="lg" variant="secondary">
                  <SquarePenIcon />
                  Quick capture
                </Button>
              }
            />
          </nav>
        </div>
        {cloneElement(
          sample,
          {
            className: cn(
              buttonVariants({ variant: "ghost", size: "sm" }),
              "absolute top-4 right-4 rounded-full text-xs",
            ),
          },
          <>
            <PlayIcon className="size-3 fill-current" />
            Watch a sample
          </>,
        )}
        {!open && error && (
          <p role="alert" className="relative mt-2">
            {error}
          </p>
        )}
      </section>
      <DialogContent keepMounted initialFocus="#one-thing" className="max-w-2xl gap-0 p-0">
        <DialogTitle className="sr-only">Quick capture</DialogTitle>
        <DialogClose
          aria-label="Close quick capture"
          className="absolute top-4 right-4 z-10 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
        >
          <XIcon className="size-4" />
        </DialogClose>
        {children}
        {error && (
          <p role="alert" className="px-5 py-3 text-destructive">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
