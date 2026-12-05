// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { RecipientTable } from "./PagedData";
import { api } from "./api";
vi.mock("./api", () => ({ api: vi.fn() }));
it("shows per-email evidence and refreshes without claiming SMTP delivery", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers();
  const host = document.createElement("div");
  const root = createRoot(host);
  const item = {
    id: "recipient",
    name: "Recipient",
    email: "recipient@example.com",
    company: "",
    blocked: false,
    replied: false,
    deliveries: [
      {
        id: "message",
        step: 0,
        occurrence: 1,
        status: "Sent; delivery unconfirmed",
        sentAt: null,
        error: "",
      },
    ],
  };
  vi.mocked(api).mockResolvedValue({
    items: [item],
    pagination: { page: 0, total: 1, size: 50 },
  });
  try {
    await act(async () =>
      root.render(
        <RecipientTable operation={vi.fn()} kind="campaigns" id="campaign" />,
      ),
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(host.textContent).toContain("Sent; delivery unconfirmed");
    expect(host.textContent).not.toContain("Delivery confirmed");
    vi.mocked(api).mockResolvedValue({
      items: [
        {
          ...item,
          replied: true,
          deliveries: [
            {
              ...item.deliveries[0],
              status: "Delivery reported",
              readReceiptAt: "2026-12-02T14:00:00Z",
              imageTracking: true,
              firstImageLoadAt: "2026-12-02T13:00:00Z",
            },
          ],
        },
      ],
      pagination: { page: 0, total: 1, size: 50 },
    });
    await act(async () => {
      Array.from(host.querySelectorAll("button"))
        .find((b) => b.textContent === "Refresh status")!
        .click();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });
    expect(host.textContent).toContain("Delivery reported");
    expect(host.textContent).toContain("Replied");
    expect(host.textContent).toContain("Read receipt reported");
    expect(host.textContent).toContain("Image loaded / possible open");
    expect(host.textContent).not.toContain("Delivery confirmed");
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
  }
});
