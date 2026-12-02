import { expect, test } from "@playwright/test";

test("two real tabs preserve edits and reject stale draft writes through PostgreSQL", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill("browser@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic-browser-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  const other = await context.newPage();
  await other.goto("/");
  await expect(other.getByRole("button", { name: "Sign out" })).toBeVisible();
  for (const tab of [page, other]) {
    await tab
      .getByRole("button", { name: "New campaign", exact: true })
      .first()
      .click();
    await expect(tab.getByLabel("Campaign name", { exact: true })).toHaveValue(
      "QA saved draft",
    );
  }
  const saved = page.waitForResponse(
    (response) =>
      response.url().includes("/api/mutate/") && response.status() === 200,
  );
  await page
    .getByLabel("Campaign name", { exact: true })
    .fill("First tab saved");
  await saved;
  const conflict = other.waitForResponse(
    (response) =>
      response.url().includes("/api/mutate/") && response.status() === 409,
  );
  await other
    .getByLabel("Campaign name", { exact: true })
    .fill("Second tab unsaved");
  await conflict;
  await expect(other.getByRole("alert")).toContainText(
    "Changes were not saved",
  );
  await expect(other.getByLabel("Campaign name", { exact: true })).toHaveValue(
    "Second tab unsaved",
  );
  const state = await page.request.get("/api/state/");
  expect((await state.json()).draft.name).toBe("First tab saved");
  other.on("dialog", (dialog) => dialog.accept());
  await other.getByRole("button", { name: "Discard changes" }).click();
  await expect(other.getByLabel("Campaign name", { exact: true })).toHaveValue(
    "First tab saved",
  );
  await other.getByRole("button", { name: "Sign out" }).click();
  await expect(
    other.getByRole("button", { name: "Sign in", exact: true }),
  ).toBeVisible();
});
