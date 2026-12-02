import type { State } from "./model";

let csrfToken = "";
let workspacePages: Record<string, number> = {};
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
export async function api<T>(path: string, data?: unknown): Promise<T> {
  const [endpoint, query] = path.split("?", 2);
  const response = await fetch(`/api/${endpoint}/${query ? `?${query}` : ""}`, {
    method: data === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": csrfToken,
      "X-Echo-Compact": "1",
      "X-Echo-Pages": JSON.stringify(workspacePages),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const result = await response.json().catch(() => {
    throw new ApiError(
      "The server returned an unexpected response.",
      response.status,
    );
  });
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw new ApiError(
      "The server returned an unexpected response.",
      response.status,
    );
  if (!response.ok)
    throw new ApiError(
      typeof result.detail === "string"
        ? result.detail
        : JSON.stringify(result),
      response.status,
    );
  if (result.pagination && result.currentAccountId) {
    workspacePages = Object.fromEntries(
      Object.entries(result.pagination)
        .filter(
          ([, value]) => value && typeof value === "object" && "page" in value,
        )
        .map(([key, value]) => [key, (value as { page: number }).page]),
    );
  }
  if (path === "logout") workspacePages = {};
  if (result.csrfToken) csrfToken = result.csrfToken;
  const workspace =
    path === "state" ||
    path === "view" ||
    path === "mutate" ||
    /^(senders|conversations|groups)\/[^/]+\/(test|reply|delete)$/.test(path);
  if (
    workspace &&
    (result.version !== 1 ||
      fields.some((field) => !Array.isArray(result[field])) ||
      !("draft" in result))
  )
    throw new ApiError(
      "The server returned an invalid workspace. Your edits have not been discarded.",
      response.status,
    );
  return result as T;
}

const fields = [
  "senders",
  "groups",
  "templates",
  "campaigns",
  "accounts",
  "suppression",
  "conversations",
] as const;

export function preconditions(state: State, patch: Record<string, unknown>) {
  if (!state.revisions) return undefined; // Backend-first rolling upgrade.
  const expected: Record<string, string | null> = {};
  for (const [field, value] of Object.entries(patch)) {
    if (field === "draft") expected.draft = state.revisions.draft ?? null;
    else
      for (const row of value as Record<string, unknown>[]) {
        const key = `${field}:${row.id || row.email}`;
        expected[key] = state.revisions[key] ?? null;
      }
  }
  return expected;
}

export function reconcile(
  server: State,
  started: State,
  current: State,
  acknowledged: Record<string, unknown> = {},
) {
  const pending = changes(started, current);
  const expected = preconditions(started, pending);
  const written = preconditions(started, acknowledged) ?? {};
  if (expected && server.revisions) {
    for (const [key, version] of Object.entries(expected)) {
      if (!(key in written) && version !== (server.revisions[key] ?? null))
        throw new ApiError(
          "This record changed in another session. Your edits are retained. Discard changes to reload the current version.",
          409,
        );
    }
  }
  return mergePending(server, pending);
}
export function changes(before: State, after: State): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const field of fields) {
    const old = new Map(
      (before[field] as unknown as Record<string, unknown>[]).map((row) => [
        row.id || row.email,
        JSON.stringify(row),
      ]),
    );
    const changed = (
      after[field] as unknown as Record<string, unknown>[]
    ).filter((row) => JSON.stringify(row) !== old.get(row.id || row.email));
    if (changed.length) patch[field] = changed;
  }
  if (JSON.stringify(before.draft) !== JSON.stringify(after.draft))
    patch.draft = after.draft;
  return patch;
}

export function mergePending(
  server: State,
  pending: Record<string, unknown>,
): State {
  const result = { ...server };
  for (const field of fields) {
    const items = pending[field] as Record<string, unknown>[] | undefined;
    if (!items) continue;
    const map = new Map(
      (server[field] as unknown as Record<string, unknown>[]).map((row) => [
        row.id || row.email,
        row,
      ]),
    );
    for (const row of items) map.set(row.id || row.email, row);
    Object.assign(result, { [field]: [...map.values()] });
  }
  if ("draft" in pending) result.draft = pending.draft as State["draft"];
  return result;
}
