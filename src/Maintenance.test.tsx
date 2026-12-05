// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { PasswordSettings, MaintenanceAction } from "./Maintenance";
import { api } from "./api";
vi.mock("./api", () => ({ api: vi.fn() }));
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  HTMLDialogElement.prototype.showModal = vi.fn();
  HTMLDialogElement.prototype.close = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});
async function input(
  element: HTMLInputElement | HTMLTextAreaElement,
  value: string,
) {
  await act(async () => {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(
      element,
      value,
    );
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit() {
  await act(async () => {
    host
      .querySelector("form")!
      .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}
it("checks password confirmation and clears secret inputs after success", async () => {
  vi.mocked(api).mockResolvedValue({});
  await act(async () => root.render(<PasswordSettings />));
  const fields = host.querySelectorAll("input");
  await input(fields[0], "old-secret");
  await input(fields[1], "new-secret-long");
  await input(fields[2], "mismatch");
  await submit();
  expect(api).not.toHaveBeenCalled();
  expect(host.textContent).toContain("do not match");
  await input(fields[2], "new-secret-long");
  await submit();
  expect(api).toHaveBeenCalledWith("account/password", {
    currentPassword: "old-secret",
    newPassword: "new-secret-long",
  });
  expect(Array.from(fields).every((field) => field.value === "")).toBe(true);
  expect(host.textContent).toContain("Password changed");
});
it("requires explicit provider review and sends the not-sent outcome", async () => {
  const operation = vi.fn().mockResolvedValue(undefined);
  await act(async () =>
    root.render(
      <MaintenanceAction
        kind="uncertain"
        identifier="job-1"
        operation={operation}
      />,
    ),
  );
  await act(async () => host.querySelector("button")!.click());
  expect(host.textContent).toContain("duplicate");
  await act(async () => {
    const select = host.querySelector("select")!;
    select.value = "not_sent";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await input(host.querySelector("textarea")!, "Checked provider log");
  const confirm = Array.from(host.querySelectorAll("button")).find(
    (b) => b.textContent === "Confirm",
  )!;
  expect(confirm.disabled).toBe(true);
  await act(async () =>
    (host.querySelector('input[type="checkbox"]') as HTMLInputElement).click(),
  );
  await submit();
  expect(operation).toHaveBeenCalledWith("queue/job-1/resolve", {
    outcome: "not_sent",
    note: "Checked provider log",
  });
});
it("keeps the reason visible when suppression removal is rejected", async () => {
  const operation = vi
    .fn()
    .mockRejectedValue(new Error("Unsubscribe protected"));
  await act(async () =>
    root.render(
      <MaintenanceAction
        kind="suppression"
        identifier="person@example.com"
        operation={operation}
      />,
    ),
  );
  await act(async () => host.querySelector("button")!.click());
  await input(host.querySelector("textarea")!, "Review wrong block");
  await act(async () =>
    (host.querySelector('input[type="checkbox"]') as HTMLInputElement).click(),
  );
  await submit();
  expect(host.textContent).toContain("Unsubscribe protected");
  expect(host.querySelector("textarea")!.value).toBe("Review wrong block");
});
