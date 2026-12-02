// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import Forms from "./Forms";
import { seed } from "./model";

it("saves edited credentials before testing without closing the sender form", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const state = seed();
  const sender = state.senders[0];
  const testSender = vi.fn().mockResolvedValue(undefined);
  const close = vi.fn();
  try {
    await act(async () =>
      root.render(
        <Forms
          modal={{ kind: "sender", value: sender }}
          state={state}
          close={close}
          commit={vi.fn()}
          testSender={testSender}
        />,
      ),
    );
    const password = host.querySelector(
      'input[type="password"]',
    ) as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(password, "changed-synthetic-secret");
      password.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const button = Array.from(host.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Save & test"),
    )!;
    expect(button.disabled).toBe(false);
    await act(async () => button.click());
    expect(testSender).toHaveBeenCalledWith(
      expect.objectContaining({
        id: sender.id,
        password: "changed-synthetic-secret",
      }),
    );
    expect(close).not.toHaveBeenCalled();
    expect(password.value).toBe("");
    expect(host.textContent).toContain("SMTP and IMAP connection tests passed");
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
