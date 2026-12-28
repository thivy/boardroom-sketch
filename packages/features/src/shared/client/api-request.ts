import { askForAccount } from "@app/features/shared/client/account-need";

/** A refusal from the app's own API, with the server's words and what kind of refusal it is. */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export async function errorFrom(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => ({}))) as { error?: string; code?: string };
  return new ApiError(response.status, body.error ?? "Something went wrong", body.code);
}

/**
 * Calls the app's own API and returns its JSON; a failed call throws the server's `error` message. A
 * change that needs a GitHub account asks for one; reads that need one just fail quietly.
 */
export async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new ApiError(0, "The app is not answering. It may be restarting.");
  }
  if (!response.ok) {
    const error = await errorFrom(response);
    if (error.code === "account" && init?.method) askForAccount();
    throw error;
  }
  return (await response.json()) as T;
}

/** The options for sending `body` as JSON. */
export const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
