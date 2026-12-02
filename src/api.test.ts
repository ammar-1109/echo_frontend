import { afterEach, expect, it, vi } from "vitest";
import { api, ApiError, preconditions, reconcile } from "./api";
import { seed, newCampaign } from "./model";

afterEach(() => vi.unstubAllGlobals());

it("rejects invalid successful snapshots instead of replacing pending state", async () => {
  for (const body of [
    "<html>Proxy error</html>",
    "null",
    '{"detail":"not a workspace"}',
  ]) {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(body, { status: 200 })),
    );
    await expect(api("state")).rejects.toBeInstanceOf(ApiError);
  }
});

it("preserves HTTP conflict status for save recovery", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        new Response('{"detail":"Changed elsewhere"}', { status: 409 }),
      ),
  );
  await expect(api("mutate", { patch: {} })).rejects.toMatchObject({
    status: 409,
    message: "Changed elsewhere",
  });
});

it("uses per-record preconditions and permits acknowledged save revisions", () => {
  const started = {
    ...seed(),
    draft: newCampaign(),
    revisions: { draft: "v1" },
  };
  const current = { ...started, draft: { ...started.draft, name: "Newer" } };
  const server = { ...started, revisions: { draft: "v2" } };
  expect(preconditions(started, { draft: current.draft })).toEqual({
    draft: "v1",
  });
  expect(() => reconcile(server, started, current)).toThrow(
    "changed in another session",
  );
  expect(
    reconcile(server, started, current, { draft: started.draft }).draft?.name,
  ).toBe("Newer");
});
