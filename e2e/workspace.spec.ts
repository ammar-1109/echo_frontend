import { expect, test, type Page } from "@playwright/test";
import type { State } from "../src/model";

// Real browser/React UI with a deterministic API boundary. Django contracts and
// PostgreSQL locking are tested by the backend suite, not simulated as coverage here.
async function workspace(page: Page, role: "Admin" | "User" = "Admin") {
  let authenticated = false;
  let rejectNextWrite = false;
  let heldRead: (() => Promise<void>) | undefined;
  const state: State = {
    version: 1,
    currentAccountId: "1",
    senders: [],
    groups: [],
    templates: [],
    campaigns: [],
    conversations: [],
    suppression: [],
    draft: null,
    activity: [],
    accounts: [
      {
        id: "1",
        name: "QA account",
        email: "qa@example.com",
        role,
        active: true,
        senderIds: [],
      },
    ],
  };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/session/")
      return route.fulfill({ json: { authenticated, csrfToken: "test-csrf" } });
    if (path === "/api/login/") {
      authenticated = true;
      return route.fulfill({ json: { csrfToken: "test-csrf" } });
    }
    if (path === "/api/logout/") {
      authenticated = false;
      return route.fulfill({ json: { ok: true } });
    }
    if (!authenticated)
      return route.fulfill({
        status: 403,
        json: { detail: "Authentication required" },
      });
    if (path === "/api/audience/preview/")
      return route.fulfill({
        json: {
          count: 0,
          contacts: [],
          duplicates: 0,
          excluded: 0,
          startUtc: null,
          timezone: "UTC",
        },
      });
    if (path === "/api/state/") {
      const snapshot = structuredClone(state);
      if (heldRead) {
        const wait = heldRead;
        heldRead = undefined;
        await wait();
      }
      return route.fulfill({ json: snapshot });
    }
    if (path === "/api/mutate/") {
      if (rejectNextWrite) {
        rejectNextWrite = false;
        return route.fulfill({
          status: 400,
          json: { patch: { groups: { "0": { name: ["Rejected for test"] } } } },
        });
      }
      const patch = route.request().postDataJSON().patch;
      if ("draft" in patch) state.draft = patch.draft;
      if (patch.groups) state.groups = patch.groups;
      return route.fulfill({ json: state });
    }
    throw new Error(`Unexpected API call: ${path}`);
  });
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill("qa@example.com");
  await page.getByLabel("Password", { exact: true }).fill("test-only-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return {
    state,
    rejectWrite: () => {
      rejectNextWrite = true;
    },
    holdRead: (wait: () => Promise<void>) => {
      heldRead = wait;
    },
  };
}

test("login, validated group form, failed-save recovery, reload and logout", async ({
  page,
}) => {
  const api = await workspace(page);
  await page
    .getByRole("button", { name: "Recipient Groups", exact: true })
    .click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Create recipient group" });
  await dialog.getByLabel("Group name", { exact: true }).fill("QA contacts");
  const emails = dialog.locator("textarea");
  await emails.fill("invalid");
  await dialog
    .getByRole("button", { name: "Create group", exact: true })
    .click();
  await expect(dialog.getByRole("alert")).toContainText("valid email");
  await emails.fill("recipient@example.com");
  api.rejectWrite();
  await dialog
    .getByRole("button", { name: "Create group", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("Changes were not saved");
  await expect(
    page.getByRole("heading", { name: "QA contacts" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Retry saving" }).click();
  await expect.poll(() => api.state.groups.length).toBe(1);
  await page.reload();
  await page
    .getByRole("button", { name: "Recipient Groups", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "QA contacts" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});

test("delayed refresh cannot erase a new campaign draft", async ({ page }) => {
  const api = await workspace(page);
  await page.getByRole("button", { name: "Campaigns", exact: true }).click();
  let release!: () => void;
  let started!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const began = new Promise<void>((resolve) => {
    started = resolve;
  });
  api.holdRead(async () => {
    started();
    await held;
  });
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await began;
  await page
    .getByRole("button", { name: "New campaign", exact: true })
    .first()
    .click();
  await page
    .getByLabel("Campaign name", { exact: true })
    .fill("Keep this draft");
  release();
  await expect.poll(() => api.state.draft?.name).toBe("Keep this draft");
  await expect(page.getByLabel("Campaign name", { exact: true })).toHaveValue(
    "Keep this draft",
  );
});

test("ordinary user has no account-administration navigation", async ({
  page,
}) => {
  await workspace(page, "User");
  await expect(
    page.getByRole("button", { name: "Access", exact: true }),
  ).toHaveCount(0);
  await page
    .getByRole("button", { name: "Recipient Groups", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Create group", exact: true }),
  ).toBeVisible();
});

for (const width of [360, 390, 768, 1366, 1920]) {
  test(`group dialog keyboard and viewport at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await workspace(page);
    const navigation = page.getByRole("button", { name: "Open navigation" });
    if (await navigation.isVisible()) await navigation.click();
    await page
      .getByRole("button", { name: "Recipient Groups", exact: true })
      .click();
    const trigger = page.getByRole("button", {
      name: "Create group",
      exact: true,
    });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Create recipient group" });
    await expect(dialog).toBeVisible();
    await expect
      .poll(() =>
        dialog.evaluate((node) => node.contains(document.activeElement)),
      )
      .toBe(true);
    const bounds = await dialog.boundingBox();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
    await dialog
      .getByLabel("Group name", { exact: true })
      .fill("QA 日本語 — long group name");
    await page.screenshot({ path: info.outputPath(`dialog-${width}.png`) });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });
}

test("safe exported HTML executes no marker and requests no external resources", async ({
  page,
  context,
}) => {
  await page.route("**/api/session/", (route) =>
    route.fulfill({ json: { authenticated: false, csrfToken: "test" } }),
  );
  await page.goto("/");
  const output = await page.evaluate(async () => {
    const modulePath = "/src/EmailPreview.tsx";
    const { emailDocument } = await import(modulePath);
    return emailDocument(
      `<p>Safe layout</p><script>window.qaMarker=1</script><img src="https://outside.invalid/image" onerror="window.qaMarker=2"><iframe src="https://outside.invalid/frame"></iframe><a href="javascript:window.qaMarker=3">Link</a>`,
      `@import url("https://outside.invalid/style"); body{background:url(https://outside.invalid/pixel)} </style><script>window.qaMarker=4</script>`,
    );
  });
  const exported = await context.newPage();
  const requests: string[] = [];
  await exported.route("**/*", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await exported.setContent(output);
  await expect(
    exported.getByText("Safe layout", { exact: true }),
  ).toBeVisible();
  expect(
    await exported.evaluate(() => Reflect.get(window, "qaMarker")),
  ).toBeUndefined();
  expect(requests).toEqual([]);
  await exported.close();
});
