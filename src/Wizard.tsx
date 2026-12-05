import { prebuiltTemplates } from "./emailTemplates";
import { WorkspacePager } from "./PagedData";
import EmailPreview from "./EmailPreview";
import { templateCss } from "./TemplateStudio";
import { useEffect, useState } from "react";
import { api } from "./api";
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Clock,
  Users,
  Mail,
  ShieldCheck,
  Plus,
  Trash2,
  Eye,
  Save,
  CalendarDays,
} from "lucide-react";
import { estimateDays, type State, type Campaign, type Sender } from "./model";
import { Badge, Field, Drawer, Next } from "./ui";
type Props = {
  loadPage?: (path: string, data: unknown) => Promise<void>;
  state: State;
  draft: Campaign;
  update: (c: Campaign) => void;
  save: (c: Campaign) => void;
  close: () => void;
  addGroup: () => void;
  addSender: () => void;
  notice: (s: string) => void;
};
export default function Wizard({
  loadPage,
  state,
  draft,
  update,
  save,
  close,
  addGroup,
  addSender,
  notice,
}: Props) {
  const original = state.campaigns.find(
    (c) => c.id === draft.id && c.status !== "Draft",
  );
  const editing = !!original;
  const [step, setStep] = useState(editing ? 1 : 0);
  const [selected, setSelected] = useState(0);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState("");
  const patch = (p: Partial<Campaign>) => update({ ...draft, ...p });
  const [audience, setAudience] = useState<{
    count: number;
    senders?: Pick<
      Sender,
      "id" | "email" | "status" | "limit" | "hourlyLimit" | "minInterval"
    >[];
    contacts: Campaign["audience"];
    duplicates: number;
    excluded: number;
    suppressed?: number;
    startUtc?: string | null;
  }>({ count: 0, contacts: [], duplicates: 0, excluded: 0 });
  const [audienceReady, setAudienceReady] = useState(false);
  const [audienceError, setAudienceError] = useState("");
  const audienceKey = JSON.stringify({
    groupIds: draft.groupIds,
    senderIds: draft.senderIds,
    excludeRecent: false,
    timezone: draft.timezone,
    start: draft.start,
  });
  const [resolvedAudienceKey, setResolvedAudienceKey] = useState("");
  useEffect(() => {
    if (editing) return;
    let live = true;
    const timer = setTimeout(() => {
      setAudienceReady(false);
      void api<typeof audience>("audience/preview", JSON.parse(audienceKey))
        .then((result) => {
          if (live) {
            setAudience(result);
            setResolvedAudienceKey(audienceKey);
            setAudienceReady(true);
            setAudienceError("");
          }
        })
        .catch((error) => {
          if (live) {
            setAudienceError(String(error));
            setAudienceReady(false);
          }
        });
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [audienceKey, editing]);
  const previewCurrent =
    editing || (audienceReady && resolvedAudienceKey === audienceKey);
  const recipientCount = original
    ? (original.audienceCount ?? original.audience.length)
    : audience.count;
  const senders =
    audience.senders ??
    state.senders.filter(
      (s) => draft.senderIds.includes(s.id) && s.status === "Ready",
    );
  const days = draft.timeBlocks?.length
    ? null
    : estimateDays(
        recipientCount,
        draft.steps,
        senders,
        draft.randomizeInterval
          ? (draft.interval + (draft.intervalMax ?? draft.interval)) / 2
          : draft.interval,
        draft.windowStart,
        draft.windowEnd,
      );
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
  function validate(n: number) {
    if (!previewCurrent)
      return audienceError || "Wait for the audience check to finish.";
    if (
      n >= 0 &&
      (!draft.name.trim() || (!editing && (!recipientCount || !senders.length)))
    )
      return "Add a name, an eligible audience, and at least one ready sender.";
    if (n >= 1 && draft.steps.some((s) => !s.subject.trim() || !s.body.trim()))
      return "Every email needs a subject and message.";
    if (
      n === 2 &&
      draft.timeBlocks?.some(
        (block, index, blocks) =>
          block.start >= block.end ||
          blocks
            .slice(0, index)
            .some(
              (other) =>
                other.day === block.day &&
                other.start < block.end &&
                block.start < other.end,
            ),
      )
    )
      return "Custom time windows must have an end after their start and cannot overlap.";
    if (
      n === 2 &&
      (draft.windowEnd <= draft.windowStart ||
        draft.interval < 30 ||
        (!draft.weekdays && draft.sendingDays?.length === 0) ||
        (draft.randomizeInterval &&
          (draft.intervalMax ?? 0) < draft.interval) ||
        !draft.timezone.trim())
    )
      return "Check your sending hours, time zone, and timing.";

    return "";
  }
  function next() {
    const err = validate(step);
    setError(err);
    if (err) return;
    if (step < 2) setStep(step + 1);
    else
      save({
        ...draft,
        audience: audience.contacts,
        status: editing ? "Paused" : draft.start ? "Scheduled" : "Running",
      });
  }
  const editStep = (
    key: "subject" | "body" | "delay",
    value: string | number,
  ) =>
    patch({
      steps: draft.steps.map((s, i) =>
        i === selected ? { ...s, [key]: value } : s,
      ),
    });
  return (
    <div className="wizard">
      {loadPage && (
        <>
          <WorkspacePager state={state} collection="groups" load={loadPage} />
          <WorkspacePager state={state} collection="senders" load={loadPage} />
        </>
      )}
      {audienceError && (
        <p className="error-banner" role="alert">
          {audienceError}
        </p>
      )}
      {!previewCurrent && !audienceError && (
        <p role="status">Checking eligible recipients…</p>
      )}
      {audience.startUtc && (
        <p>
          Scheduled in {draft.timezone}: {audience.startUtc}. Duration is an
          estimate; eligibility is checked again at launch.
        </p>
      )}
      <div className="wizard-title">
        <button
          className="icon-button"
          onClick={close}
          aria-label="Back to campaigns"
        >
          <ArrowLeft size={19} />
        </button>
        <div>
          <h1>{editing ? "Edit campaign" : "New campaign"}</h1>
          <p>A thoughtful message. The right people. Your timing.</p>
        </div>
        <Badge>{editing ? "Paused for editing" : "Draft"}</Badge>
      </div>
      <nav className="stepper" aria-label="Campaign steps">
        {["Audience & Senders", "Email Sequence", "Review & Schedule"].map(
          (t, i) => (
            <button
              key={t}
              disabled={editing && i === 0}
              className={step === i ? "current" : step > i ? "done" : ""}
              onClick={() => {
                if (i <= step || (i === step + 1 && !validate(step))) {
                  setStep(i);
                  setError("");
                } else setError(validate(step));
              }}
            >
              <span>{step > i ? <Check size={15} /> : i + 1}</span>
              <b>{t}</b>
              {i < 2 && <ChevronRight size={15} />}
            </button>
          ),
        )}
      </nav>
      {editing && (
        <section className="panel">
          <Field label="Campaign name">
            <input
              value={draft.name}
              onChange={(e) => patch({ name: e.target.value })}
            />
          </Field>
          <p>
            Recipients and senders stay fixed. Changes apply only to remaining
            sends. Completed sends are never reset. Save changes, then resume
            from the campaign page.
          </p>
        </section>
      )}
      <div className="wizard-grid">
        <div className="wizard-main">
          {step === 0 && (
            <>
              <section className="panel">
                <Field label="Campaign name">
                  <input
                    value={draft.name}
                    onChange={(e) => patch({ name: e.target.value })}
                    placeholder="e.g. December introductions"
                  />
                </Field>
              </section>
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Who would you like to reach?</h2>
                    <p>Choose groups or add a new audience.</p>
                  </div>
                  <button onClick={addGroup}>
                    <Plus size={15} />
                    Add contacts
                  </button>
                </div>
                <div className="choice-list">
                  {state.groups.map((g) => (
                    <label
                      className={`choice ${draft.groupIds.includes(g.id) ? "selected" : ""}`}
                      key={g.id}
                    >
                      <input
                        type="checkbox"
                        checked={draft.groupIds.includes(g.id)}
                        onChange={() =>
                          patch({ groupIds: toggle(draft.groupIds, g.id) })
                        }
                      />
                      <span className="choice-icon">
                        <Users size={19} />
                      </span>
                      <span className="grow">
                        <strong>{g.name}</strong>
                        <small>{g.description}</small>
                      </span>
                      <span className="count">
                        {(g.contactCount ?? g.contacts.length).toLocaleString()}
                        <small>contacts</small>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="safety">
                  <p>
                    You can use the same audience and sender in another
                    campaign. Previous campaign history stays unchanged.
                  </p>
                  {previewCurrent && (audience.suppressed ?? 0) > 0 && (
                    <p>
                      {audience.suppressed} suppressed recipient(s) excluded.
                    </p>
                  )}
                  <div className="always">
                    <ShieldCheck size={16} />
                    <span>
                      Unsubscribed and bounced contacts are always skipped.
                    </span>
                  </div>
                </div>
              </section>
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Choose your senders</h2>
                    <p>Emails are spaced out across your selected mailboxes.</p>
                  </div>
                  <button onClick={addSender}>
                    <Plus size={15} />
                    Add sender
                  </button>
                </div>
                <div className="sender-choices">
                  {state.senders.map((s) => (
                    <label
                      className={`choice ${draft.senderIds.includes(s.id) ? "selected" : ""}`}
                      key={s.id}
                    >
                      <input
                        type="checkbox"
                        disabled={s.status !== "Ready"}
                        checked={draft.senderIds.includes(s.id)}
                        onChange={() =>
                          patch({ senderIds: toggle(draft.senderIds, s.id) })
                        }
                      />
                      <div className="grow">
                        <strong>{s.name}</strong>
                        <small>{s.email}</small>
                      </div>
                      <div className="sender-limit">
                        <Badge tone={s.status === "Ready" ? "green" : "amber"}>
                          {s.status}
                        </Badge>
                        <small>{s.limit} emails / day</small>
                      </div>
                    </label>
                  ))}
                </div>
                <div className="subtle-note">
                  <Mail size={16} />
                  Balanced sending. Follow-ups stay with the original sender.
                </div>
              </section>
            </>
          )}
          {step === 1 && (
            <section className="panel sequence-panel">
              <div className="section-heading">
                <div>
                  <h2>Make your introduction</h2>
                  <p>Keep it personal, clear, and easy to reply to.</p>
                </div>
                <button onClick={() => setPreview(true)}>
                  <Eye size={15} />
                  Preview
                </button>
              </div>
              <div className="sequence-layout">
                <div className="sequence-nav">
                  {draft.steps.map((_, i) => (
                    <button
                      className={selected === i ? "active" : ""}
                      key={i}
                      onClick={() => setSelected(i)}
                    >
                      <Mail size={16} />
                      <span>{i === 0 ? "First email" : `Follow-up ${i}`}</span>
                      {i > 0 && (
                        <small>After {draft.steps[i].delay} days</small>
                      )}
                    </button>
                  ))}
                  <button
                    className="text-button"
                    onClick={() => {
                      patch({
                        steps: [
                          ...draft.steps,
                          {
                            subject: "Following up",
                            body: "Hi {{first_name}},\n\nJust checking in on my previous email. Would this be useful for your team?\n\nBest,\nAmmar",
                            delay: 3,
                          },
                        ],
                      });
                      setSelected(draft.steps.length);
                    }}
                  >
                    <Plus size={16} />
                    Add follow-up
                  </button>
                </div>
                <div className="editor">
                  <Field label="Use a template">
                    <select
                      value={draft.steps[selected].templateId || ""}
                      onChange={(e) => {
                        const t = [
                          ...prebuiltTemplates,
                          ...state.templates,
                        ].find((t) => t.id === e.target.value);
                        if (t)
                          patch({
                            steps: draft.steps.map((s, i) =>
                              i === selected
                                ? {
                                    ...s,
                                    subject: t.subject,
                                    body: t.body,
                                    format: t.format || "text",
                                    html: t.html || "",
                                    css: t.css || "",
                                    accent: t.accent,
                                    background: t.background,
                                    radius: t.radius,
                                    templateId: t.id,
                                    delay: s.delay,
                                  }
                                : s,
                            ),
                          });
                        else
                          patch({
                            steps: draft.steps.map((s, i) =>
                              i === selected
                                ? { ...s, templateId: undefined }
                                : s,
                            ),
                          });
                      }}
                    >
                      <option value="">Custom message</option>
                      {draft.steps[selected].templateId &&
                        ![...prebuiltTemplates, ...state.templates].some(
                          (t) => t.id === draft.steps[selected].templateId,
                        ) && (
                          <option value={draft.steps[selected].templateId}>
                            Previously selected template
                          </option>
                        )}
                      <optgroup label="Prebuilt templates">
                        {prebuiltTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Your saved templates">
                        {state.templates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </Field>
                  <p className="footnote">
                    Selecting a template replaces this email’s content. Edit the
                    copy below; the original template stays unchanged. Switching
                    to Custom keeps your current content.
                  </p>
                  {loadPage && (
                    <WorkspacePager
                      state={state}
                      collection="templates"
                      load={loadPage}
                    />
                  )}
                  <Field label="Email format">
                    <select
                      value={draft.steps[selected].format || "text"}
                      onChange={(e) =>
                        patch({
                          steps: draft.steps.map((s, i) =>
                            i === selected
                              ? {
                                  ...s,
                                  format: e.target.value as "text" | "html",
                                }
                              : s,
                          ),
                        })
                      }
                    >
                      <option value="text">Plain text</option>
                      <option value="html">HTML + CSS</option>
                    </select>
                  </Field>
                  {selected > 0 && (
                    <div className="inline-fields">
                      <Field label="Wait days">
                        <input
                          type="number"
                          min="1"
                          max="90"
                          value={draft.steps[selected].delay}
                          onChange={(e) =>
                            editStep(
                              "delay",
                              Math.max(1, Number(e.target.value)),
                            )
                          }
                        />
                      </Field>
                      <button
                        className="icon-button danger"
                        aria-label="Remove follow-up"
                        disabled={
                          editing && selected < (original?.steps.length ?? 0)
                        }
                        onClick={() => {
                          patch({
                            steps: draft.steps.filter((_, i) => i !== selected),
                          });
                          setSelected(0);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  )}
                  <Field label="Subject">
                    <input
                      value={draft.steps[selected].subject}
                      onChange={(e) => editStep("subject", e.target.value)}
                    />
                  </Field>
                  {draft.steps[selected].format === "html" && (
                    <>
                      <Field label="Email HTML">
                        <textarea
                          className="code-editor"
                          value={draft.steps[selected].html || ""}
                          onChange={(e) =>
                            patch({
                              steps: draft.steps.map((s, i) =>
                                i === selected
                                  ? { ...s, html: e.target.value }
                                  : s,
                              ),
                            })
                          }
                        />
                      </Field>
                      <Field label="Email CSS">
                        <textarea
                          value={draft.steps[selected].css || ""}
                          onChange={(e) =>
                            patch({
                              steps: draft.steps.map((s, i) =>
                                i === selected
                                  ? { ...s, css: e.target.value }
                                  : s,
                              ),
                            })
                          }
                        />
                      </Field>
                    </>
                  )}
                  <Field
                    label={
                      draft.steps[selected].format === "html"
                        ? "Plain-text version"
                        : "Message"
                    }
                  >
                    <textarea
                      className="message-editor"
                      value={draft.steps[selected].body}
                      onChange={(e) => editStep("body", e.target.value)}
                    />
                  </Field>
                  <div className="editor-footer">
                    <button
                      onClick={() =>
                        editStep(
                          "body",
                          draft.steps[selected].body + " {{first_name}}",
                        )
                      }
                    >
                      Insert first name
                    </button>
                    <small>Fallback: “there”</small>
                  </div>
                </div>
              </div>
              <div className="always">
                <ShieldCheck size={16} />
                Follow-ups stop when someone replies, unsubscribes, or bounces.
              </div>
            </section>
          )}
          {step === 2 && (
            <>
              <section className="panel">
                <h2>Emails per recipient</h2>
                <p>
                  Each count is the total for this campaign, including sends
                  already completed. One means send once, even after editing.
                </p>
                {draft.steps.map((email, index) => (
                  <div className="review-row" key={index}>
                    <div>
                      <strong>
                        {index === 0 ? "First email" : `Follow-up ${index}`}
                      </strong>
                      <p>{email.subject}</p>
                    </div>
                    <Field
                      label={`Times per recipient — ${index === 0 ? "first email" : `follow-up ${index}`}`}
                    >
                      <input
                        type="number"
                        min="1"
                        max="10"
                        value={email.sendCount ?? 1}
                        onChange={(e) =>
                          patch({
                            steps: draft.steps.map((s, i) =>
                              i === index
                                ? {
                                    ...s,
                                    sendCount: Math.min(
                                      10,
                                      Math.max(1, Number(e.target.value)),
                                    ),
                                  }
                                : s,
                            ),
                          })
                        }
                      />
                    </Field>
                    {(email.sendCount ?? 1) > 1 && (
                      <Field
                        label={`Days between repeats — email ${index + 1}`}
                      >
                        <input
                          type="number"
                          min="1"
                          max="90"
                          value={email.repeatDelay ?? 1}
                          onChange={(e) =>
                            patch({
                              steps: draft.steps.map((s, i) =>
                                i === index
                                  ? {
                                      ...s,
                                      repeatDelay: Math.min(
                                        90,
                                        Math.max(1, Number(e.target.value)),
                                      ),
                                    }
                                  : s,
                              ),
                            })
                          }
                        />
                      </Field>
                    )}
                  </div>
                ))}
                <p>
                  Total:{" "}
                  {draft.steps.reduce((n, s) => n + (s.sendCount ?? 1), 0)}{" "}
                  emails per recipient, unless they reply, unsubscribe, or
                  sending fails. The campaign ends when no sends remain.
                </p>
              </section>
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>A final look before you send</h2>
                    <p>{draft.name}</p>
                  </div>
                  <button onClick={() => setPreview(true)}>
                    <Eye size={15} />
                    Preview email
                  </button>
                </div>
                <div className="review-row">
                  <Users size={19} />
                  <div className="grow">
                    <strong>
                      {recipientCount.toLocaleString()} recipients
                    </strong>
                    <small>
                      {draft.groupIds.length} groups · duplicates and exclusions
                      removed
                    </small>
                  </div>
                  <button className="text-button" onClick={() => setStep(0)}>
                    Edit
                  </button>
                </div>
                <div className="review-row">
                  <Mail size={19} />
                  <div className="grow">
                    <strong>
                      {draft.steps.length} email
                      {draft.steps.length > 1 ? "s" : ""} in your sequence
                    </strong>
                    <small>{draft.steps[0].subject}</small>
                  </div>
                  <button className="text-button" onClick={() => setStep(1)}>
                    Edit
                  </button>
                </div>
              </section>
              <section className="panel">
                <h2>When should we send?</h2>
                <p>
                  Stay within your working hours, with a little space between
                  emails.
                </p>
                <div className="form-grid">
                  <Field
                    label="Start time"
                    hint="Leave blank to start when you launch."
                  >
                    <input
                      type="datetime-local"
                      value={draft.start}
                      onChange={(e) => patch({ start: e.target.value })}
                    />
                  </Field>
                  <Field label="Time zone">
                    <select
                      value={draft.timezone}
                      onChange={(e) => patch({ timezone: e.target.value })}
                    >
                      {Array.from(
                        new Set([
                          draft.timezone,
                          "Asia/Calcutta",
                          "UTC",
                          "America/New_York",
                          "Europe/London",
                        ]),
                      ).map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Send from">
                    <input
                      type="time"
                      value={draft.windowStart}
                      onChange={(e) => patch({ windowStart: e.target.value })}
                    />
                  </Field>
                  <Field label="Send until">
                    <input
                      type="time"
                      value={draft.windowEnd}
                      onChange={(e) => patch({ windowEnd: e.target.value })}
                    />
                  </Field>
                </div>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={draft.weekdays}
                    onChange={(e) =>
                      patch({
                        weekdays: e.target.checked,
                        sendingDays: draft.sendingDays || [0, 1, 2, 3, 4, 5, 6],
                      })
                    }
                  />
                  Weekdays only
                </label>
                {!draft.weekdays && (
                  <fieldset>
                    <legend>Sending days</legend>
                    <div className="inline-fields" style={{ flexWrap: "wrap" }}>
                      {[
                        "Monday",
                        "Tuesday",
                        "Wednesday",
                        "Thursday",
                        "Friday",
                        "Saturday",
                        "Sunday",
                      ].map((day, index) => (
                        <label className="check-line" key={day}>
                          <input
                            type="checkbox"
                            checked={(
                              draft.sendingDays || [0, 1, 2, 3, 4, 5, 6]
                            ).includes(index)}
                            onChange={(e) => {
                              const current = draft.sendingDays || [
                                0, 1, 2, 3, 4, 5, 6,
                              ];
                              if (!e.target.checked && current.length === 1) {
                                setError(
                                  "Keep at least one sending day selected.",
                                );
                                return;
                              }
                              setError("");
                              patch({
                                sendingDays: e.target.checked
                                  ? [...current, index].sort()
                                  : current.filter((value) => value !== index),
                              });
                            }}
                          />
                          {day}
                        </label>
                      ))}
                    </div>
                    <small>
                      Days follow the campaign’s selected time zone.
                    </small>
                  </fieldset>
                )}
                <details>
                  <summary>Custom time windows per day</summary>
                  <p>
                    These windows override the days and hours above. Follow-up
                    delays count only selected sending days.
                  </p>
                  {(draft.timeBlocks || []).map((block, index) => (
                    <div className="form-grid" key={index}>
                      <select
                        aria-label={`Window ${index + 1} day`}
                        value={block.day}
                        onChange={(e) =>
                          patch({
                            timeBlocks: draft.timeBlocks!.map((b, i) =>
                              i === index
                                ? { ...b, day: Number(e.target.value) }
                                : b,
                            ),
                          })
                        }
                      >
                        {[
                          "Monday",
                          "Tuesday",
                          "Wednesday",
                          "Thursday",
                          "Friday",
                          "Saturday",
                          "Sunday",
                        ].map((day, i) => (
                          <option value={i} key={day}>
                            {day}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={`Window ${index + 1} start`}
                        type="time"
                        value={block.start}
                        onChange={(e) =>
                          patch({
                            timeBlocks: draft.timeBlocks!.map((b, i) =>
                              i === index ? { ...b, start: e.target.value } : b,
                            ),
                          })
                        }
                      />
                      <input
                        aria-label={`Window ${index + 1} end`}
                        type="time"
                        value={block.end}
                        onChange={(e) =>
                          patch({
                            timeBlocks: draft.timeBlocks!.map((b, i) =>
                              i === index ? { ...b, end: e.target.value } : b,
                            ),
                          })
                        }
                      />
                      <button
                        type="button"
                        onClick={() =>
                          patch({
                            timeBlocks: draft.timeBlocks!.filter(
                              (_, i) => i !== index,
                            ),
                          })
                        }
                      >
                        Remove window {index + 1}
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={(draft.timeBlocks?.length || 0) >= 28}
                    onClick={() =>
                      patch({
                        timeBlocks: [
                          ...(draft.timeBlocks || []),
                          { day: 0, start: "09:00", end: "17:00" },
                        ],
                      })
                    }
                  >
                    Add time window
                  </button>
                </details>
                <p>
                  Follow-ups use sending days: a one-day delay after Friday
                  sends on Monday when only weekdays are selected. Mailbox
                  limits apply across campaigns.
                </p>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={draft.imageTracking ?? false}
                    onChange={(e) => patch({ imageTracking: e.target.checked })}
                  />
                  Track image loads (possible opens)
                </label>
                <p>
                  Add an invisible, transparent 1×1 image to future emails.
                  Image loads can be automatic or blocked, so they do not
                  confirm reading or delivery. External email apps require a
                  public HTTPS tracking address; localhost is for local testing
                  only.
                </p>
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={draft.requestReadReceipt ?? false}
                    onChange={(e) =>
                      patch({ requestReadReceipt: e.target.checked })
                    }
                  />
                  Request read receipt
                </label>
                <p>
                  Ask the recipient’s email app to return a receipt. They can
                  decline or their app may not support it. Applies only to
                  future campaign emails; receipts do not stop follow-ups.
                </p>
                <details>
                  <summary>Advanced sending settings</summary>
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={draft.randomizeInterval || false}
                      onChange={(e) =>
                        patch({
                          randomizeInterval: e.target.checked,
                          intervalMax: Math.max(
                            draft.interval,
                            draft.intervalMax || 180,
                          ),
                        })
                      }
                    />
                    Randomize pauses between emails
                  </label>
                  <Field
                    label={
                      draft.randomizeInterval
                        ? "Minimum pause (seconds), per sender"
                        : "Seconds between emails, per sender"
                    }
                  >
                    <input
                      type="number"
                      min="30"
                      value={draft.interval}
                      onChange={(e) =>
                        patch({
                          interval: Math.max(30, Number(e.target.value)),
                          ...(draft.randomizeInterval
                            ? {
                                intervalMax: Math.max(
                                  draft.intervalMax || 180,
                                  Number(e.target.value),
                                ),
                              }
                            : {}),
                        })
                      }
                    />
                  </Field>
                  {draft.randomizeInterval && (
                    <Field label="Maximum pause (seconds), per sender">
                      <input
                        type="number"
                        min={draft.interval}
                        max="86400"
                        value={draft.intervalMax || 180}
                        onChange={(e) =>
                          patch({ intervalMax: Number(e.target.value) })
                        }
                      />
                    </Field>
                  )}
                  <p>
                    {draft.randomizeInterval &&
                      "Each sender sends one email, then waits a randomly chosen duration within this range. No bulk bursts. "}
                    Mailbox rolling 24-hour caps, hourly caps, and minimum
                    spacing still apply. Smart send timing spaces messages; it
                    does not guarantee inbox delivery.
                  </p>
                </details>
              </section>
              <section className="panel">
                <h2>Pre-send checklist</h2>
                {[
                  "Audience selected and duplicates removed",
                  "Unsubscribed and bounced contacts excluded",
                  "Sender mailboxes selected",
                  "Follow-ups stop when a contact replies",
                ].map((t) => (
                  <div className="check-item" key={t}>
                    <Check size={16} />
                    {t}
                  </div>
                ))}
                <div className="notice">
                  Launching schedules real email. Review your audience, sender
                  accounts, and message before continuing.
                </div>
              </section>
            </>
          )}
        </div>
        <aside className="campaign-summary">
          <div className="summary-heading">
            <span className="summary-icon">
              <CalendarDays size={21} />
            </span>
            <h2>Your campaign</h2>
          </div>
          <dl>
            <div>
              <dt>Audience</dt>
              <dd>
                {recipientCount.toLocaleString()}
                <small>eligible contacts</small>
              </dd>
            </div>
            <div>
              <dt>Senders</dt>
              <dd>
                {senders.length}
                <small>
                  {senders.reduce((n, s) => n + s.limit, 0)} emails / day
                  maximum
                </small>
              </dd>
            </div>
            <div>
              <dt>Sequence</dt>
              <dd>
                {draft.steps.reduce((n, s) => n + (s.sendCount ?? 1), 0)}
                <small>
                  email{draft.steps.length > 1 ? "s" : ""} per recipient
                </small>
              </dd>
            </div>
            <div>
              <dt>Estimated duration</dt>
              <dd>
                {days ? `~${days} days` : "—"}
                <small>
                  {draft.weekdays ? "sending weekdays" : "sending days"}
                </small>
              </dd>
            </div>
          </dl>
          <div className="summary-note">
            <Clock size={16} />
            <p>
              Estimate includes follow-ups and spacing. Replies, shared
              capacity, and pauses can change the finish date.
            </p>
          </div>
          {(audience.duplicates > 0 || audience.excluded > 0) && (
            <p className="summary-exclusions">
              {audience.duplicates} duplicates removed · {audience.excluded}{" "}
              contacts skipped
            </p>
          )}
          <div className="summary-bottom">
            <ShieldCheck size={17} />
            <span>Your sending limits stay in place.</span>
          </div>
        </aside>
      </div>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <footer className="wizard-footer">
        <div>
          <button
            onClick={() => {
              save({
                ...draft,
                audience: audience.contacts,
                status: editing ? "Paused" : "Draft",
              });
              notice("Saving draft to your account…");
            }}
          >
            <Save size={15} />
            {editing ? "Save changes (keep paused)" : "Save as draft"}
          </button>
          <span className="muted saved">
            Draft changes saved to your account
          </span>
        </div>
        <div>
          {step > (editing ? 1 : 0) && (
            <button onClick={() => setStep(step - 1)}>
              <ArrowLeft size={16} />
              Back
            </button>
          )}
          <Next onClick={next}>
            {step === 0
              ? "Continue to sequence"
              : step === 1
                ? "Review & schedule"
                : editing
                  ? "Save changes (keep paused)"
                  : draft.start
                    ? "Schedule campaign"
                    : "Launch campaign"}
          </Next>
        </div>
      </footer>
      {preview && (
        <Drawer
          title="Email preview"
          description="Example personalization"
          close={() => setPreview(false)}
        >
          <div className="email-preview">
            <small>From {senders[0]?.email || "your selected sender"}</small>
            <h3>
              {draft.steps[selected]?.subject.replaceAll(
                "{{first_name}}",
                audience.contacts[0]?.name.split(" ")[0] || "there",
              )}
            </h3>
            {draft.steps[selected]?.format === "html" ? (
              <EmailPreview
                html={(draft.steps[selected].html || "").replaceAll(
                  "{{first_name}}",
                  audience.contacts[0]?.name.split(" ")[0] || "there",
                )}
                css={templateCss(draft.steps[selected])}
              />
            ) : (
              <p>
                {draft.steps[selected]?.body.replaceAll(
                  "{{first_name}}",
                  audience.contacts[0]?.name.split(" ")[0] || "there",
                )}
              </p>
            )}
          </div>
        </Drawer>
      )}
    </div>
  );
}
