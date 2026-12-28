import {
  CircleQuestionMarkIcon,
  GavelIcon,
  LightbulbIcon,
  LockIcon,
  QuoteIcon,
  SquareCheckIcon,
  TriangleAlertIcon,
  type AppIcon,
} from "@app/ui/components/icons";
import type { FlowType } from "@app/features/shared/flow/flow-model";

export const TYPE_ICONS: Record<FlowType, AppIcon> = {
  proposal: LightbulbIcon,
  decision: GavelIcon,
  action: SquareCheckIcon,
  question: CircleQuestionMarkIcon,
  risk: TriangleAlertIcon,
  claim: QuoteIcon,
  constraint: LockIcon,
};
