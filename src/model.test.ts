import { describe, it, expect } from "vitest";
import {
  eligibleAudience,
  estimateDays,
  seed,
  canDeactivate,
  replyOnly,
  type Group,
} from "./model";
describe("audience eligibility", () => {
  const groups: Group[] = [
    {
      id: "a",
      name: "A",
      description: "",
      contacts: [
        { id: "1", email: " Person@company.example ", name: "P", company: "" },
        { id: "2", email: "blocked@company.example", name: "B", company: "" },
        { id: "3", email: "bad", name: "Bad", company: "" },
      ],
    },
    {
      id: "b",
      name: "B",
      description: "",
      contacts: [
        { id: "4", email: "person@company.example", name: "P", company: "" },
        {
          id: "5",
          email: "recent@company.example",
          name: "R",
          company: "",
          lastContact: "2026-12-01T00:00:00Z",
        },
      ],
    },
  ];
  it("deduplicates across groups, normalizes emails, and excludes invalid and suppressed contacts", () => {
    const r = eligibleAudience(
      groups,
      ["a", "b"],
      [{ email: "BLOCKED@company.example", reason: "Unsubscribed" }],
    );
    expect(r.contacts.map((c) => c.email)).toEqual([
      "person@company.example",
      "recent@company.example",
    ]);
    expect(r.duplicates).toBe(1);
    expect(r.excluded).toBe(2);
  });
  it("allows recently contacted people while preserving suppression", () => {
    const r = eligibleAudience(
      groups,
      ["a", "b"],
      [{ email: "blocked@company.example", reason: "Unsubscribed" }],
    );
    expect(r.contacts).toHaveLength(2);
    expect(r.excluded).toBe(2);
  });
});
describe("campaign duration", () => {
  it("rounds upward and accounts for all sequence steps", () => {
    const s = seed();
    expect(
      estimateDays(
        1406,
        [{ subject: "Hi", body: "Hello", delay: 0 }],
        s.senders,
      ),
    ).toBe(9);
    expect(
      estimateDays(
        1406,
        [
          { subject: "Hi", body: "Hello", delay: 0 },
          { subject: "Again", body: "Hi", delay: 3 },
        ],
        s.senders,
      ),
    ).toBe(17);
  });
  it("returns no estimate when there is no capacity", () =>
    expect(estimateDays(10, [], [])).toBe(null));
  it("limits capacity by the available sending window", () => {
    const s = seed();
    expect(
      estimateDays(
        20,
        [{ subject: "Hi", body: "Hi", delay: 0 }],
        s.senders.slice(0, 1),
        3600,
        "09:00",
        "10:00",
      ),
    ).toBe(20);
  });
});
describe("reply-only inbox", () => {
  it("requires both a portal campaign and incoming reply", () => {
    const s = seed();
    const outOnly = {
      ...s.conversations[0],
      id: "out",
      messages: s.conversations[0].messages.filter(
        (m) => m.direction === "out",
      ),
    };
    const unrelated = {
      ...s.conversations[0],
      id: "other",
      campaignId: "unknown",
    };
    expect(
      replyOnly([...s.conversations, outOnly, unrelated], s.campaigns),
    ).toHaveLength(3);
  });
});
describe("admin safeguards", () => {
  it("protects the final active administrator", () => {
    const s = seed();
    expect(canDeactivate(s.accounts, "a1")).toBe(false);
    expect(canDeactivate(s.accounts, "a2")).toBe(true);
  });
});

it("duplicates a campaign without stale schedule, edit revision or sending history", async () => {
  const { newCampaign, duplicateCampaign } = await import("./model");
  const original = {
    ...newCampaign(),
    name: "Original",
    status: "Completed" as const,
    start: "2020-01-01T09:00",
    editingRevision: "old",
    groupIds: ["group"],
    senderIds: ["sender"],
    accepted: 1,
    replies: 1,
    audienceCount: 1,
    imageLoads: 1,
  };
  const copy = duplicateCampaign(original);
  expect(copy.id).not.toBe(original.id);
  expect(copy.start).toBe("");
  expect(copy.status).toBe("Draft");
  expect(copy.editingRevision).toBeUndefined();
  expect(copy.audienceCount).toBeUndefined();
  expect(copy.accepted).toBe(0);
  expect(copy.replies).toBe(0);
  expect(copy.imageLoads).toBeUndefined();
  expect(copy.groupIds).toEqual(original.groupIds);
  expect(copy.senderIds).toEqual(original.senderIds);
  copy.steps[0].subject = "Copy only";
  expect(original.steps[0].subject).not.toBe("Copy only");
});
