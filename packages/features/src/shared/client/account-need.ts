import { createStore } from "@app/features/shared/client/create-store";

/** Something was asked for that needs a GitHub account. The settings feature shows the question. */
const need = createStore(
  {
    open: false,
    /** What to do once an account has been chosen. */
    then: undefined as (() => void) | undefined,
  },
  { onUnused: () => {} },
);

export const useAccountNeed = need.useStore;

export const askForAccount = (then?: () => void) => need.set({ open: true, then });

export function closeAccountQuestion(chosen: boolean) {
  const { then } = need.get();
  need.reset();
  if (chosen) then?.();
}
