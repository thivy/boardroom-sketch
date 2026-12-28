import { AccountError } from "@app/contracts";
import { json } from "@app/features/shared/server/http";

/**
 * The response for work that could not start because of the GitHub account, so the page can ask the
 * person to choose one. Undefined for any other error.
 */
export const accountProblem = (error: unknown): Response | undefined =>
  error instanceof AccountError
    ? json({ error: error.message, code: "account", problem: error.code }, 409)
    : undefined;
