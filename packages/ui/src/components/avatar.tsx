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
        "size-8 shrink-0 overflow-hidden rounded-full border-0 bg-secondary text-xs font-medium",
        className,
      )}
    >
      {src && <AvatarImage src={src} alt="" className="size-full object-cover" />}
      <AvatarFallback>{initials}</AvatarFallback>
    </Root>
  );
}
