import type { NoteRect } from "@app/contracts";
import { vars } from "@app/ui/lib/utils";

export const regionClasses = "absolute left-(--x) top-(--y) w-(--w) h-(--h)";
export const bounds = ({ x, y, w, h }: NoteRect, angle = 0) =>
  vars({
    "--x": `${x * 100}%`,
    "--y": `${y * 100}%`,
    "--w": `${w * 100}%`,
    "--h": `${h * 100}%`,
    "--angle": `${angle}deg`,
  });
