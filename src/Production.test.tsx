// @vitest-environment jsdom
import { act, type SetStateAction } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { seed, newCampaign, type State } from "./model";
import { api, ApiError } from "./api";
import Production from "./Production";
import { emailDocument } from "./EmailPreview";

vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  api: vi.fn(),
}));
vi.mock("./App", () => ({
  default: ({
    state,
    setState,
    refresh,
    operation,
    signOut,
  }: {
    state: State;
    setState: (action: SetStateAction<State>) => void;
    refresh: () => void;
    operation: (path: string, data: unknown) => Promise<void>;
    signOut: () => Promise<void>;
  }) => (
    <>
      <output>{state.draft?.name}</output>
      <button
        onClick={() =>
          setState((s) => ({
            ...s,
            draft: { ...s.draft!, name: "Latest edit" },
          }))
        }
      >
        Edit
      </button>
      <button onClick={refresh}>Refresh</button>
      <button
        onClick={() =>
          setState((s) => ({
            ...s,
            draft: { ...s.draft!, name: "Newer edit" },
          }))
        }
      >
        Edit again
      </button>
      <button onClick={() => void signOut().catch(() => undefined)}>
        Sign out
      </button>
      <button onClick={() => void operation("test", {}).catch(() => undefined)}>
        Operation
      </button>
    </>
  ),
}));
let root: Root;
let host: HTMLDivElement;
let server: State;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}
async function click(text: string) {
  await act(async () => {
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent === text)!
      .click();
  });
}
beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  server = { ...seed(), draft: { ...newCampaign(), name: "Original" } };
  vi.mocked(api)
    .mockReset()
    .mockImplementation(async (path, data) => {
      if (path === "session") return { authenticated: true };
      if (path === "mutate")
        return { ...server, ...(data as { patch: object }).patch };
      return server;
    });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root.render(<Production />);
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});

it("keeps edits made while refresh is in flight", async () => {
  const response = deferred<State>();
  vi.mocked(api).mockImplementationOnce(() => response.promise);
  await click("Refresh");
  await click("Edit");
  await act(async () => response.resolve(server));
  expect(host.querySelector("output")!.textContent).toBe("Latest edit");
  expect(
    vi
      .mocked(api)
      .mock.calls.some(
        ([path, data]) =>
          path === "mutate" && JSON.stringify(data).includes("Latest edit"),
      ),
  ).toBe(true);
});
it("retains failed saves and retries the same edit", async () => {
  vi.mocked(api).mockRejectedValueOnce(new Error("Offline"));
  await click("Edit");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(host.querySelector("output")!.textContent).toBe("Latest edit");
  expect(host.textContent).toContain("Changes were not saved");
  await click("Retry saving");
  expect(host.querySelector("output")!.textContent).toBe("Latest edit");
  expect(host.textContent).not.toContain("Changes were not saved");
});
it("keeps edits made during a mailbox or reply operation", async () => {
  const response = deferred<State>();
  vi.mocked(api).mockImplementationOnce(() => response.promise);
  await click("Operation");
  await click("Edit");
  await act(async () => response.resolve(server));
  expect(host.querySelector("output")!.textContent).toBe("Latest edit");
});
it("exports the same inert document used by preview", () => {
  const output = emailDocument(
    '<script>window.bad=1</script><img src="https://evil.invalid" onerror="bad()"><a href="javascript:bad()">Go</a>',
    "</style><script>bad()</script>",
  );
  const doc = new DOMParser().parseFromString(output, "text/html");
  expect(doc.querySelector("script")).toBeNull();
  expect(doc.querySelector("[onerror]")).toBeNull();
  expect(doc.querySelector("a")?.hasAttribute("href")).toBe(false);
  expect(doc.querySelector("img")?.hasAttribute("src")).toBe(false);
  expect(
    doc
      .querySelector('meta[http-equiv="Content-Security-Policy"]')
      ?.getAttribute("content"),
  ).toContain("default-src 'none'");
});

it("serializes two commands started in the same event turn", async () => {
  const response = deferred<State>();
  vi.mocked(api).mockImplementationOnce(() => response.promise);
  await act(async () => {
    const button = Array.from(host.querySelectorAll("button")).find(
      (b) => b.textContent === "Operation",
    )!;
    button.click();
    button.click();
  });
  expect(
    vi.mocked(api).mock.calls.filter(([path]) => path === "test"),
  ).toHaveLength(1);
  await act(async () => response.resolve(server));
});

it("preserves edits made during a save and sends their next patch", async () => {
  const response = deferred<State>();
  vi.mocked(api).mockImplementationOnce(() => response.promise);
  await click("Edit");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  await click("Edit again");
  await act(async () =>
    response.resolve({
      ...server,
      draft: { ...server.draft!, name: "Latest edit" },
    }),
  );
  expect(host.querySelector("output")!.textContent).toBe("Newer edit");
  expect(
    vi.mocked(api).mock.calls.filter(([path]) => path === "mutate"),
  ).toHaveLength(2);
});

it("does not silently rebase a local edit onto another tab's new version", async () => {
  server.revisions = { draft: "v1" };
  const response = deferred<State>();
  vi.mocked(api).mockImplementationOnce(() => response.promise);
  await click("Refresh");
  await click("Edit");
  await act(async () =>
    response.resolve({
      ...server,
      revisions: { draft: "v2" },
      draft: { ...server.draft!, name: "Other tab" },
    }),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(host.querySelector("output")!.textContent).toBe("Latest edit");
  expect(host.textContent).toContain("changed in another session");
  expect(
    vi.mocked(api).mock.calls.filter(([path]) => path === "mutate"),
  ).toHaveLength(0);
});

it("retains conflict input and retries with the original precondition", async () => {
  server.revisions = { draft: "v1" };
  vi.mocked(api).mockRejectedValueOnce(new ApiError("Changed elsewhere", 409));
  await click("Edit");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(host.querySelector("output")!.textContent).toBe("Latest edit");
  await click("Retry saving");
  const writes = vi
    .mocked(api)
    .mock.calls.filter(([path]) => path === "mutate");
  expect(writes).toHaveLength(2);
  expect(writes[0][1]).toEqual(writes[1][1]);
  expect(writes[0][1]).toHaveProperty("ifMatch.draft", "v1");
});

it("explicit discard reloads current server data instead of the stale baseline", async () => {
  vi.mocked(api).mockRejectedValueOnce(new Error("Offline"));
  await click("Edit");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  vi.spyOn(window, "confirm").mockReturnValueOnce(true);
  vi.mocked(api).mockResolvedValueOnce({
    ...server,
    draft: { ...server.draft!, name: "Other tab" },
  });
  await click("Discard changes");
  expect(host.querySelector("output")!.textContent).toBe("Other tab");
});

it("blocks refresh, commands and edits during logout then clears the workspace", async () => {
  const response = deferred<State>();
  vi.mocked(api).mockImplementationOnce(() => response.promise);
  await click("Sign out");
  await click("Refresh");
  await click("Operation");
  await click("Edit");
  expect(host.querySelector("output")!.textContent).toBe("Original");
  await act(async () => response.resolve(server));
  expect(host.querySelector("output")).toBeNull();
  expect(host.textContent).toContain("Welcome back");
  expect(
    vi
      .mocked(api)
      .mock.calls.filter(([path]) => path === "test" || path === "mutate"),
  ).toHaveLength(0);
});

it("does not start logout while a refresh is in flight", async () => {
  const response = deferred<State>();
  vi.mocked(api).mockImplementationOnce(() => response.promise);
  await click("Refresh");
  await click("Sign out");
  expect(vi.mocked(api).mock.calls.some(([path]) => path === "logout")).toBe(
    false,
  );
  await act(async () => response.resolve(server));
});

it("recovers pending input after reauthentication to the same account", async () => {
  server.currentAccountId = server.accounts[0].id;
  vi.mocked(api).mockRejectedValueOnce(new ApiError("Session expired", 403));
  vi.mocked(api).mockResolvedValueOnce({ authenticated: false });
  await click("Edit");
  await act(async () => {
    await vi.advanceTimersByTimeAsync(500);
  });
  expect(host.textContent).toContain("Welcome back");
  expect(
    host.querySelector<HTMLInputElement>('input[type="email"]')!.readOnly,
  ).toBe(true);
  await act(async () => {
    host
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  expect(host.querySelector("output")!.textContent).toBe("Latest edit");
});
