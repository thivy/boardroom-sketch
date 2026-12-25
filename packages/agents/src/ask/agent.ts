import { instructions } from "./instructions";

export const ask = (body: string, live: boolean) =>
  `${instructions}\n\nThe transcript${live ? " so far; the meeting is still going on" : ""}:\n\n${body}`;
