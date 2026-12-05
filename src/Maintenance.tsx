import { useState, type FormEvent } from "react";
import { api } from "./api";
import { Drawer, Field } from "./ui";

type Operation = (path: string, data: unknown) => Promise<void>;

export function PasswordSettings() {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (password !== confirm) {
      setError("New passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await api("account/password", {
        currentPassword: current,
        newPassword: password,
      });
      setCurrent("");
      setPassword("");
      setConfirm("");
      setSuccess(
        "Password changed. This session stays signed in; other sessions will be signed out.",
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2>Change password</h2>
      <form className="stack" onSubmit={submit}>
        <Field label="Current password">
          <input
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field label="New password">
          <input
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        <Field label="Confirm new password">
          <input
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        <button className="primary" disabled={busy}>
          {busy ? "Changing…" : "Change password"}
        </button>
        {error && <p role="alert">{error}</p>}
        {success && <p role="status">{success}</p>}
      </form>
    </section>
  );
}

export function MaintenanceAction({
  kind,
  identifier,
  operation,
  after,
}: {
  kind: "uncertain" | "contact" | "suppression";
  identifier: string;
  operation: Operation;
  after?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState("sent");
  const [sentAt, setSentAt] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const title =
    kind === "uncertain"
      ? "Resolve uncertain send"
      : kind === "contact"
        ? "Remove contact"
        : "Remove suppression";
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (kind === "uncertain") {
        await operation(`queue/${identifier}/resolve`, {
          outcome,
          note,
          ...(outcome === "sent"
            ? { sentAt: new Date(sentAt).toISOString() }
            : {}),
        });
      } else if (kind === "contact")
        await operation(`contacts/${identifier}/delete`, {});
      else
        await operation("suppressions/remove", {
          email: identifier,
          reason: note,
        });
      setOpen(false);
      setNote("");
      setConfirmed(false);
      after?.();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        onClick={() => {
          setOpen(true);
          setError("");
        }}
      >
        {title}
      </button>
      {open && (
        <Drawer
          title={title}
          close={() => {
            if (!busy) setOpen(false);
          }}
        >
          <form className="stack" onSubmit={submit}>
            <p>
              {kind === "uncertain"
                ? "Check your provider’s records first. Retrying a message that was already sent can create a duplicate."
                : kind === "contact"
                  ? "Remove this contact from this group only. Existing campaign recipients and email history stay unchanged."
                  : "Allow future campaigns to use this address. Previously cancelled or failed messages will not be restarted."}
            </p>
            {kind === "uncertain" && (
              <>
                <Field label="Provider review outcome">
                  <select
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value)}
                  >
                    <option value="sent">Provider shows it was sent</option>
                    <option value="not_sent">
                      Provider shows it was not sent
                    </option>
                  </select>
                </Field>
                {outcome === "sent" && (
                  <Field label="Provider submission time (your local time)">
                    <input
                      type="datetime-local"
                      required
                      value={sentAt}
                      onChange={(e) => setSentAt(e.target.value)}
                    />
                  </Field>
                )}
              </>
            )}
            {kind !== "contact" && (
              <Field
                label={
                  kind === "uncertain"
                    ? "Provider review note"
                    : "Reason for removing this block"
                }
              >
                <textarea
                  required
                  maxLength={500}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
            )}
            <label className="check-line">
              <input
                type="checkbox"
                required
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {kind === "uncertain"
                ? "I checked the provider records and confirm this outcome."
                : "I understand and confirm this removal."}
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy || !confirmed}>
              {busy ? "Saving…" : "Confirm"}
            </button>
          </form>
        </Drawer>
      )}
    </>
  );
}
