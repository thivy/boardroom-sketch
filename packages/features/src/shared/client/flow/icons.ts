import {
  CircleQuestionMarkIcon,
  GavelIcon,
  LightbulbIcon,
  LockIcon,
  QuoteIcon,
  SquareCheckIcon,
  TriangleAlertIcon,
  type LucideIcon,
} from "lucide-react";
import type { FlowType } from "../../flow/flow-model";

export const TYPE_ICONS: Record<FlowType, LucideIcon> = {
  proposal: LightbulbIcon,
  decision: GavelIcon,
  action: SquareCheckIcon,
  question: CircleQuestionMarkIcon,
  risk: TriangleAlertIcon,
  claim: QuoteIcon,
  constraint: LockIcon,
};
