import { prebuiltTemplates } from "./emailTemplates";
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
    root.render(<Wizard {...props} draft={{ ...draft, groupIds: [] }} />),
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

it("copies a prebuilt template into the selected step and exposes editable HTML and CSS", async () => {
  vi.mocked(api).mockResolvedValue({
    count: 1,
    contacts: [],
    excluded: 0,
    duplicates: 0,
  });
  let current = {
    ...draft,
    steps: [{ subject: "Old", body: "Old body", delay: 4 }],
  } as Campaign;
  const update = vi.fn((value: Campaign) => {
    current = value;
    root.render(<Wizard {...props} draft={current} update={update} />);
  });
  await act(async () =>
    root.render(<Wizard {...props} draft={current} update={update} />),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  await next();
  const select = host.querySelector("select")!;
  expect(select.textContent).toContain("Simple introduction");
  await act(async () => {
    select.value = prebuiltTemplates[0].id;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(current.steps[0].html).toBe(prebuiltTemplates[0].html);
  expect(current.steps[0].css).toBe(prebuiltTemplates[0].css);
  expect(current.steps[0].delay).toBe(4);
  expect(host.textContent).toContain("Email HTML");
  expect(host.textContent).toContain("Email CSS");
  expect(select.value).toBe(prebuiltTemplates[0].id);
  const html = host.querySelector(
    "textarea.code-editor",
  ) as HTMLTextAreaElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(html, "<p>Edited locally</p>");
    html.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(current.steps[0].html).toBe("<p>Edited locally</p>");
  expect(prebuiltTemplates[0].html).not.toContain("Edited locally");
  await act(async () => {
    select.value = "";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(current.steps[0].templateId).toBeUndefined();
  expect(current.steps[0].html).toBe("<p>Edited locally</p>");
});

it("lets the user choose custom days and a random pause range", async () => {
  vi.mocked(api).mockResolvedValue({
    count: 1,
    contacts: [],
    excluded: 0,
    duplicates: 0,
  });
  let current = {
    ...draft,
    weekdays: true,
    steps: [{ subject: "Hello", body: "Message", delay: 0 }],
  } as Campaign;
  const update = (value: Campaign) => {
    current = value;
    root.render(<Wizard {...props} draft={current} update={update} />);
  };
  await act(async () =>
    root.render(<Wizard {...props} draft={current} update={update} />),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  await next();
  await act(async () => {
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent?.includes("Review & schedule"))!
      .click();
  });
  const checkbox = (text: string) =>
    Array.from(host.querySelectorAll("label"))
      .find((l) => l.textContent?.trim() === text)!
      .querySelector("input")!;
  await act(async () => checkbox("Weekdays only").click());
  expect(current.sendingDays).toHaveLength(7);
  await act(async () =>
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent === "Add time window")!
      .click(),
  );
  expect(current.timeBlocks).toEqual([
    { day: 0, start: "09:00", end: "17:00" },
  ]);
  expect(host.querySelector('[aria-label="Window 1 day"]')).not.toBeNull();
  await act(async () =>
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent === "Remove window 1")!
      .click(),
  );
  expect(current.timeBlocks).toEqual([]);

  await act(async () => checkbox("Saturday").click());
  expect(current.sendingDays).not.toContain(5);
  await act(async () => checkbox("Randomize pauses between emails").click());
  expect(current.randomizeInterval).toBe(true);
  expect(current.intervalMax).toBeGreaterThanOrEqual(current.interval);
  expect(host.textContent).toContain("Maximum pause (seconds), per sender");
});

it("edits a paused campaign with per-step counts without reselecting its audience", async () => {
  const campaign: Campaign = {
    ...draft,
    status: "Paused",
    editingRevision: "revision",
    audienceCount: 12,
    steps: [
      { subject: "Introduction", body: "Hello", delay: 0, sendCount: 1 },
      {
        subject: "Followup",
        body: "Checking in",
        delay: 2,
        sendCount: 2,
        repeatDelay: 3,
      },
    ],
  };
  const save = vi.fn();
  await act(async () =>
    root.render(
      <Wizard
        {...props}
        state={{ ...state, campaigns: [campaign] }}
        draft={campaign}
        save={save}
      />,
    ),
  );
  expect(host.textContent).toContain("Edit campaign");
  expect(api).not.toHaveBeenCalled();
  await act(async () =>
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent?.includes("Review & schedule"))!
      .click(),
  );
  expect(host.textContent).toContain("Emails per recipient");
  expect(host.textContent).toContain("Times per recipient — first email");
  expect(host.textContent).toContain("Times per recipient — follow-up 1");
  expect(host.textContent).toContain("3 emails per recipient");
  await act(async () =>
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent?.includes("Save changes (keep paused)"))!
      .click(),
  );
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({
      id: campaign.id,
      status: "Paused",
      editingRevision: "revision",
    }),
  );
});

it("allows opting into read receipts without changing send counts", async () => {
  const campaign: Campaign = {
    ...draft,
    status: "Paused",
    steps: [{ subject: "Hello", body: "Message", delay: 0, sendCount: 1 }],
  };
  const update = vi.fn();
  await act(async () =>
    root.render(
      <Wizard
        {...props}
        state={{ ...state, campaigns: [campaign] }}
        draft={campaign}
        update={update}
      />,
    ),
  );
  await act(async () =>
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent?.includes("Review & schedule"))!
      .click(),
  );
  const label = Array.from(host.querySelectorAll("label")).find((l) =>
    l.textContent?.includes("Request read receipt"),
  )!;
  const checkbox = label.querySelector("input")!;
  expect(checkbox.checked).toBe(false);
  await act(async () => checkbox.click());
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({
      requestReadReceipt: true,
      steps: campaign.steps,
    }),
  );
});

it("allows invisible image tracking as a separate opt-in", async () => {
  const campaign: Campaign = {
    ...draft,
    status: "Paused",
    steps: [{ subject: "Hello", body: "Message", delay: 0, sendCount: 1 }],
  };
  const update = vi.fn();
  await act(async () =>
    root.render(
      <Wizard
        {...props}
        state={{ ...state, campaigns: [campaign] }}
        draft={campaign}
        update={update}
      />,
    ),
  );
  await act(async () =>
    Array.from(host.querySelectorAll("button"))
      .find((b) => b.textContent?.includes("Review & schedule"))!
      .click(),
  );
  const checkbox = Array.from(host.querySelectorAll("label"))
    .find((l) => l.textContent?.includes("Track image loads"))!
    .querySelector("input")!;
  expect(checkbox.checked).toBe(false);
  await act(async () => checkbox.click());
  expect(update).toHaveBeenCalledWith(
    expect.objectContaining({ imageTracking: true, steps: campaign.steps }),
  );
});

it("allows an older draft to reuse recipients without a recent-contact switch", async () => {
  vi.mocked(api).mockResolvedValue({
    count: 1,
    recent: 0,
    suppressed: 0,
    excluded: 0,
    duplicates: 0,
    contacts: [],
  });
  await act(async () =>
    root.render(
      <Wizard {...props} draft={{ ...draft, excludeRecent: true }} />,
    ),
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(350);
  });
  expect(api).toHaveBeenLastCalledWith(
    "audience/preview",
    expect.objectContaining({ excludeRecent: false }),
  );
  expect(host.textContent).not.toContain("30 days");
  expect(host.textContent).toContain("same audience and sender");
  await next();
  expect(host.textContent).toContain("Make your introduction");
});
