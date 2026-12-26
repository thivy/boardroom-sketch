import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@app/ui/components/alert-dialog";
import { Button } from "@app/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@app/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@app/ui/components/dropdown-menu";
import { ChevronDownIcon } from "@app/ui/components/icons";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@app/ui/components/popover";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@app/ui/components/sheet";
import { toast } from "@app/ui/components/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@app/ui/components/tooltip";

export function overlayExamples() {
  return {
    Dialog: (
      <Dialog>
        <DialogTrigger>Open dialog</DialogTrigger>
        <DialogContent>
          <DialogTitle>Design review</DialogTitle>
          <DialogDescription>Tuesday, 2:00–2:30 PM · Studio</DialogDescription>
          <DialogClose className="justify-self-end">Close dialog</DialogClose>
        </DialogContent>
      </Dialog>
    ),
    "Alert dialog": (
      <AlertDialog>
        <AlertDialogTrigger>Open alert</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this sample?</AlertDialogTitle>
            <AlertDialogDescription>
              This preview won’t change your saved sessions.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => toast("Sample discarded")}>
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    ),
    Sheet: (
      <Sheet>
        <SheetTrigger>Open sheet</SheetTrigger>
        <SheetContent>
          <SheetHeader>
            <SheetTitle>Session overview</SheetTitle>
            <SheetDescription>Design review · 30 minutes</SheetDescription>
          </SheetHeader>
          <p className="px-6">Review the latest prototype and confirm next steps.</p>
          <SheetFooter>
            <SheetClose>Done</SheetClose>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    ),
    "Dropdown menu": (
      <DropdownMenu onAction={(value) => toast(`Selected ${value}`)}>
        <DropdownMenuTrigger>
          View options <ChevronDownIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuRadioGroup aria-label="Sort order" defaultValue="Newest">
            <DropdownMenuRadioItem value="Newest">Newest first</DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="Oldest">Oldest first</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem value="Refresh">Refresh</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
    Popover: (
      <Popover>
        <PopoverTrigger>Show details</PopoverTrigger>
        <PopoverContent className="grid gap-3">
          <PopoverTitle>Next session</PopoverTitle>
          <PopoverDescription>Thursday at 10:00 AM, in the Atrium.</PopoverDescription>
          <PopoverClose className="justify-self-end">Got it</PopoverClose>
        </PopoverContent>
      </Popover>
    ),
    Tooltip: (
      <Tooltip aria-label="Keyboard hint">
        <TooltipTrigger>Hover or focus</TooltipTrigger>
        <TooltipContent>Press Tab to move to the next control.</TooltipContent>
      </Tooltip>
    ),
    Toast: (
      <Button
        variant="outline"
        onClick={() => toast("Reminder set", { description: "15 minutes before the session." })}
      >
        Show toast
      </Button>
    ),
  };
}
