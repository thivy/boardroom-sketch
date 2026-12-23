import { Avatar as Root, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { cn } from "@app/ui/lib/utils";

export function Avatar({
  initials,
  src,
  className,
}: {
  initials: string;
  src?: string;
  className?: string;
}) {
  return (
    <Root
      aria-hidden="true"
      className={cn(
        "inline-grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-secondary text-[11px] font-semibold shadow-control",
        className,
      )}
    >
      {src && <AvatarImage src={src} alt="" className="size-full object-cover" />}
      <AvatarFallback>{initials}</AvatarFallback>
    </Root>
  );
}
