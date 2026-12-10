// Calls to the ÉLUE backend (AWS AppSync, the same API as the website). Signed in: the customer's
// id token; otherwise the public API key. Errors come back as the server's codes
// ("open_order:EL-0012", "invalid_fields:{…}"): see codeOf / detailOf.

import { backend } from "./config";
import { freshTokens } from "./cognito";

export type GqlError = { message?: string };
export class ApiError extends Error {
  constructor(public errors: GqlError[]) {
    super(errors[0]?.message ?? "api_error");
  }
  get code() {
    return codeOf(this.errors);
  }
  get detail() {
    return detailOf(this.errors);
  }
}

export async function gql<T = Record<string, unknown>>(query: string, variables: Record<string, unknown> = {}, auth: "user" | "key" | "auto" = "auto"): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "ELUEApp/1 (native)" };
  const tokens = auth === "key" ? null : await freshTokens();
  if (tokens) headers.Authorization = tokens.id;
  else if (auth === "user") throw new ApiError([{ message: "not_signed_in" }]);
  else headers["x-api-key"] = backend.apiKey;
  const res = await fetch(backend.graphql, { method: "POST", headers, body: JSON.stringify({ query, variables }) });
  const json = (await res.json().catch(() => ({}))) as { data?: T; errors?: GqlError[] };
  if (json.errors?.length) throw new ApiError(json.errors);
  if (!res.ok || !json.data) throw new ApiError([{ message: res.status === 401 ? "not_signed_in" : `http_${res.status}` }]);
  return json.data;
}

// AWSJSON results arrive JSON-encoded more than once (the function returns JSON.stringify(...) and
// AppSync encodes it again): the website's helper unwraps until it is an object.
export { parseJsonResult as parseJson } from "@shared/json-result";

export const codeOf = (errors: GqlError[] | undefined) => (errors?.[0]?.message ?? "").split(":")[0].trim();
export function detailOf(errors: GqlError[] | undefined): string {
  const m = errors?.[0]?.message ?? "";
  const i = m.indexOf(":");
  return i < 0 ? "" : m.slice(i + 1).trim();
}
export function fieldsOf(errors: GqlError[] | undefined): Record<string, string> {
  const m = errors?.[0]?.message ?? "";
  const i = m.indexOf("invalid_fields:");
  if (i < 0) return {};
  try {
    return JSON.parse(m.slice(i + "invalid_fields:".length));
  } catch {
    return {};
  }
}
