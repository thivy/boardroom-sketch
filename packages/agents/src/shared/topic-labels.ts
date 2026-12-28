import type { SeriesNode } from "@app/contracts";
import type { Aliases } from "@app/agents/shared/context";
const day = (at: number) =>
  new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

export const datedTopic = (topic: SeriesNode, aliases: Aliases) =>
  `${aliases.of(topic.rootId)} ${topic.title} (${day(topic.startedAt)})`;
