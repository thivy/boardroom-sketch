import { instructions, visualBrief } from "./instructions";

export const buildDemo = (visual: boolean) =>
  visual
    ? `${instructions}
${visualBrief}`
    : instructions;
