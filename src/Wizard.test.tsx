// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { seed, newCampaign, type Campaign } from "./model";
import Wizard from "./Wizard";
import { api } from "./api";
vi.mock("./api", () => ({ api: vi.fn() }));
let root: Root;
let host: HTMLDivElement;
const state = seed();
const draft: Campaign = {
  ...newCampaign(),
  name: "Review",
  groupIds: state.groups.map((g) => g.id),
  senderIds: state.senders.filter((s) => s.status === "Ready").map((s) => s.id),
};
const props = {
  state,
  draft,
  update: vi.fn(),
  save: vi.fn(),
  close: vi.fn(),
  addGroup: vi.fn(),
  addSender: vi.fn(),
  notice: vi.fn(),
};
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  vi.mocked(api).mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.useRealTimers();
});
async function next() {
  await act(async () => {
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent?.includes("Continue to sequence"))!
      .click();
  });
}
it("blocks progression when server excludes all locally visible recipients", async () => {
  vi.mocked(api).mockResolvedValue({
    count: 0,
    contacts: [],
    excluded: 3,
    duplicates: 0,
  });
  await act(async () => root.render(<Wizard {...props} />));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  await next();
  expect(host.textContent).toContain("Add a name, an eligible audience");
  expect(host.textContent).toContain("3");
});
it("cannot use a stale preview while a changed audience is being checked", async () => {
  vi.mocked(api).mockResolvedValue({
    count: 100,
    contacts: [],
    excluded: 0,
    duplicates: 0,
  });
  await act(async () => root.render(<Wizard {...props} />));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  await act(async () =>
    root.render(
      <Wizard
        {...props}
        draft={{ ...draft, excludeRecent: !draft.excludeRecent }}
      />,
    ),
  );
  await next();
  expect(host.textContent).toContain("Wait for the audience check");
});
it("surfaces selected-timezone validation errors and does not advance", async () => {
  vi.mocked(api).mockRejectedValue(
    new Error("This time is skipped by daylight saving."),
  );
  await act(async () => root.render(<Wizard {...props} />));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  expect(host.textContent).toContain("daylight saving");
  await next();
  expect(host.textContent).toContain("Continue to sequence");
});
