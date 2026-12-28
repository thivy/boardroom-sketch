import { changesSchema } from "@app/agents/shared/changes-schema";

export const schema = changesSchema([
  "add_node",
  "add_edge",
  "set_status",
  "update_node",
  "link_person",
  "add_evidence",
]);
