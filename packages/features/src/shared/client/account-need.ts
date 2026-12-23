import { createStore } from "./create-store";

/** Something was asked for that needs a GitHub account. The settings feature shows the question. */
const need = createStore(
  {
    open: false,
    /** What to do once an account has been chosen. */
    then: undefined as (() => void) | undefined,
    /** What to do when somebody would rather not. */
    otherwise: undefined as (() => void) | undefined,
  },
  { onUnused: () => {} },
);

export const useAccountNeed = need.useStore;

export const askForAccount = (then?: () => void, otherwise?: () => void) =>
  need.set({ open: true, then, otherwise });

export function closeAccountQuestion(chosen: boolean) {
  const { then, otherwise } = need.get();
  need.set({ open: false, then: undefined, otherwise: undefined });
  if (chosen) then?.();
  else otherwise?.();
}
