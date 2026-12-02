import { expect, test } from "@playwright/test";

test("real API persists CSV groups, templates and encrypted sender settings", async ({
  page,
}) => {
  const senderName = `Browser sender ${Date.now()}`;
  const senderEmail = `sender${Date.now()}@example.invalid`;
  const templateName = `Browser HTML template ${Date.now()}`;
  const groupName = `Browser CSV group ${Date.now()}`;
  await page.goto("/");
  await page.getByLabel("Email", { exact: true }).fill("browser@example.com");
  await page
    .getByLabel("Password", { exact: true })
    .fill("synthetic-browser-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const nav = page.locator(".sidebar nav");
  await nav
    .getByRole("button", { name: "Recipient Groups", exact: true })
    .click();
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Group name").fill(groupName);
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "recipients.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "email,name,company\nPerson@example.com,Alex,Example\nperson@example.com,Alex,Example\nsecond@example.com,Sam,Example\n",
    ),
  });
  await dialog
    .getByLabel("Or add email addresses manually")
    .fill("third@example.com");
  const groupSaved = page.waitForResponse(
    (r) => r.url().includes("/api/mutate/") && r.status() === 200,
  );
  await dialog
    .getByRole("button", { name: "Create group", exact: true })
    .click();
  await groupSaved;
  await expect(page.getByText(groupName, { exact: true })).toBeVisible();
  await page.reload();
  await nav
    .getByRole("button", { name: "Recipient Groups", exact: true })
    .click();
  await page.getByText(groupName, { exact: true }).click();
  await expect(
    page.getByText("third@example.com", { exact: true }),
  ).toBeVisible();
  const response = await page.request.get("/api/state/", {
    headers: { "X-Echo-Compact": "1" },
  });
  const state = await response.json();
  expect(
    state.groups.find((g: { name: string }) => g.name === groupName)
      .contactCount,
  ).toBe(3);

  await nav.getByRole("button", { name: "Templates", exact: true }).click();
  await page.getByRole("button", { name: "New template", exact: true }).click();
  await page.getByLabel("Template name", { exact: true }).fill(templateName);
  await page
    .getByLabel("Subject", { exact: true })
    .fill("Hello {{first_name}}");
  await page.getByLabel("Email format").selectOption("html");
  await page.getByRole("button", { name: "HTML", exact: true }).click();
  await page
    .getByRole("textbox", { name: "HTML code", exact: true })
    .fill('<p class="hello">Hello {{first_name}}</p>');
  await page.getByRole("button", { name: "CSS", exact: true }).click();
  await page
    .getByRole("textbox", { name: "CSS code", exact: true })
    .fill(".hello { color: red; }");
  await page.getByRole("button", { name: "Plain text", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Plain-text message", exact: true })
    .fill("Hello {{first_name}}");
  await page
    .getByRole("button", { name: "Save template", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: templateName, exact: true }),
  ).toBeVisible();

  await nav
    .getByRole("button", { name: "Sender Accounts", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add sender", exact: true })
    .first()
    .click();
  await dialog.getByLabel("Account label", { exact: true }).fill(senderName);
  await dialog.getByLabel("Email address", { exact: true }).fill(senderEmail);
  await dialog
    .getByRole("combobox", { name: "Provider", exact: true })
    .selectOption("Namecheap Private Email");
  await expect(dialog.getByLabel("Outgoing server")).toHaveValue(
    "mail.privateemail.com",
  );
  await expect(dialog.getByLabel(/^Incoming IMAP server/)).toHaveValue(
    "mail.privateemail.com",
  );
  await dialog
    .getByLabel(/^Mailbox password/)
    .fill("synthetic-browser-mail-secret");
  const senderSaved = page.waitForResponse(
    (r) => r.url().includes("/api/mutate/") && r.status() === 200,
  );
  await dialog
    .getByRole("button", { name: "Save changes", exact: true })
    .click();
  await senderSaved;
  await expect(
    page.getByText(senderName, { exact: true }).first(),
  ).toBeVisible();
  const persisted = await page.request.get("/api/state/", {
    headers: { "X-Echo-Compact": "1" },
  });
  const data = await persisted.json();
  expect(JSON.stringify(data)).not.toContain("synthetic-browser-mail-secret");
  expect(
    data.senders.find((s: { name: string }) => s.name === senderName).status,
  ).toBe("Not connected");
  expect(
    data.templates.find((t: { name: string }) => t.name === templateName).css,
  ).toContain("color: red");
});
