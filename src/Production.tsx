import { useEffect, useRef, useState, type SetStateAction } from "react";
import App from "./App";
import { api, ApiError, changes, preconditions, reconcile } from "./api";
import type { State } from "./model";
import { Field } from "./ui";

export default function Production() {
  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setView] = useState<State | null>(null);
  const [saving, setSaving] = useState(false);
  const baseline = useRef<State | null>(null);
  const latest = useRef<State | null>(null);
  const busy = useRef(false);
  const closing = useRef(false);
  const failed = useRef(false);
  const generation = useRef(0);
  const recovering = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const accept = (value: State) => {
    baseline.current = value;
    latest.current = value;
    setView(value);
  };
  async function recoverSession(e: unknown, epoch: number) {
    if (!(e instanceof ApiError) || e.status !== 403) return;
    try {
      const session = await api<{ authenticated: boolean }>("session");
      if (!session.authenticated && generation.current === epoch) {
        recovering.current = true;
        const account = latest.current?.accounts.find(
          (a) => a.id === latest.current?.currentAccountId,
        );
        setEmail(account?.email ?? "");
        setAuthenticated(false);
      }
    } catch {
      /* Keep the pending edit and original failure when offline. */
    }
  }
  async function refresh() {
    if (
      busy.current ||
      closing.current ||
      failed.current ||
      !latest.current ||
      !baseline.current ||
      Object.keys(changes(baseline.current, latest.current)).length
    )
      return;
    const started = baseline.current;
    const epoch = generation.current;
    busy.current = true;
    try {
      const server = await api<State>("state");
      if (generation.current !== epoch) return;
      const merged = reconcile(server, started, latest.current!);
      baseline.current = server;
      latest.current = merged;
      setView(latest.current);
      setError("");
    } catch (e) {
      if (generation.current !== epoch) return;
      failed.current = true;
      setError(String(e));
      await recoverSession(e, epoch);
    } finally {
      if (generation.current === epoch) busy.current = false;
    }
    if (
      generation.current === epoch &&
      !failed.current &&
      Object.keys(changes(baseline.current!, latest.current!)).length
    )
      void flush();
  }
  useEffect(() => {
    let live = true;
    api<{ authenticated: boolean }>("session")
      .then(async (session) => {
        if (session.authenticated) {
          const value = await api<State>("state");
          if (live) {
            accept(value);
            setAuthenticated(true);
          }
        }
      })
      .catch((e) => {
        if (live) setError(String(e));
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
      generation.current += 1;
    };
  }, []);
  useEffect(() => {
    if (!authenticated) return;
    const id = setInterval(() => {
      void refresh();
    }, 15000);
    return () => clearInterval(id);
  }, [authenticated]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (
        baseline.current &&
        latest.current &&
        Object.keys(changes(baseline.current, latest.current)).length
      ) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);
  async function flush(retry = false) {
    if (
      busy.current ||
      !baseline.current ||
      !latest.current ||
      (failed.current && !retry)
    )
      return false;
    if (retry) failed.current = false;
    const epoch = generation.current;
    const submitted = latest.current;
    const patch = changes(baseline.current, submitted);
    if (!Object.keys(patch).length) {
      setSaving(false);
      if (retry) setError("");
      return true;
    }
    busy.current = true;
    setSaving(true);
    try {
      const server = await api<State>("mutate", {
        patch,
        ifMatch: preconditions(baseline.current, patch),
      });
      if (generation.current !== epoch) return false;
      const merged = reconcile(server, submitted, latest.current, patch);
      baseline.current = server;
      latest.current = merged;
      setView(latest.current);
      setError("");
    } catch (e) {
      if (generation.current !== epoch) return false;
      failed.current = true;
      setError(
        `Changes were not saved: ${e instanceof Error ? e.message : String(e)}`,
      );
      await recoverSession(e, epoch);
      return false;
    } finally {
      if (generation.current === epoch) {
        busy.current = false;
        setSaving(false);
      }
    }
    if (
      baseline.current &&
      latest.current &&
      Object.keys(changes(baseline.current, latest.current)).length
    )
      return await flush();
    return true;
  }
  function update(action: SetStateAction<State>) {
    if (!latest.current || closing.current) return;
    const value =
      typeof action === "function" ? action(latest.current) : action;
    latest.current = value;
    setView(value);
    setSaving(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 500);
  }
  async function operation(path: string, data: unknown) {
    if (closing.current) throw new Error("Sign out is in progress.");
    if (!(await flush()))
      throw new Error("Resolve pending save errors before continuing.");
    if (busy.current || closing.current)
      throw new Error("Wait for the current action to finish.");
    const submitted = latest.current!;
    const epoch = generation.current;
    busy.current = true;
    try {
      const server = await api<State>(path, data);
      if (generation.current !== epoch) return;
      const merged = reconcile(server, submitted, latest.current!);
      baseline.current = server;
      latest.current = merged;
      setView(latest.current);
    } catch (e) {
      if (generation.current === epoch) {
        failed.current = true;
        setError(String(e));
        await recoverSession(e, epoch);
      }
      throw e;
    } finally {
      if (generation.current === epoch) {
        busy.current = false;
        if (!failed.current) void flush();
      }
    }
  }
  if (loading)
    return (
      <div className="login">
        <h1>Opening Echo…</h1>
      </div>
    );
  if (!authenticated || !state)
    return (
      <div className="login">
        <div className="brand">
          <img src="/logo.png" alt="OneSmarter" />
          <span>
            Echo<small>by OneSmarter</small>
          </span>
        </div>
        <h1>Welcome back.</h1>
        <p>Sign in to your outreach workspace.</p>
        <form
          className="panel stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setLoading(true);
            try {
              await api("login", { email, password });
              setPassword("");
              const server = await api<State>("state");
              if (recovering.current && baseline.current && latest.current) {
                if (
                  server.currentAccountId !== baseline.current.currentAccountId
                )
                  throw new Error(
                    "Sign in with the original account to recover pending edits.",
                  );
                try {
                  const merged = reconcile(
                    server,
                    baseline.current,
                    latest.current,
                  );
                  baseline.current = server;
                  latest.current = merged;
                  setView(merged);
                } catch (e) {
                  setAuthenticated(true);
                  recovering.current = false;
                  setError(String(e));
                  return;
                }
              } else accept(server);
              recovering.current = false;
              failed.current = false;
              setAuthenticated(true);
              setError("");
              void flush();
            } catch (e) {
              setError(e instanceof Error ? e.message : String(e));
            } finally {
              setLoading(false);
            }
          }}
        >
          <Field label="Email">
            <input
              required
              type="email"
              autoComplete="username"
              value={email}
              readOnly={recovering.current}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field label="Password">
            <input
              required
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {error && (
            <p role="alert" className="error-banner">
              {error}
            </p>
          )}
          <button className="primary" type="submit">
            Sign in
          </button>
        </form>
      </div>
    );
  return (
    <>
      {error && (
        <div className="server-error" role="alert">
          {error}
          <button onClick={() => void flush(true)}>Retry saving</button>
          <button
            onClick={async () => {
              if (
                !busy.current &&
                baseline.current &&
                window.confirm("Discard unsaved workspace changes?")
              ) {
                if (timer.current) clearTimeout(timer.current);
                busy.current = true;
                closing.current = true;
                const epoch = generation.current;
                try {
                  const server = await api<State>("state");
                  if (generation.current === epoch) {
                    accept(server);
                    failed.current = false;
                    setSaving(false);
                    setError("");
                  }
                } catch (e) {
                  setError(String(e));
                } finally {
                  if (generation.current === epoch) {
                    busy.current = false;
                    closing.current = false;
                  }
                }
              }
            }}
          >
            Discard changes
          </button>
          <button onClick={() => setError("")}>Dismiss</button>
        </div>
      )}
      <App
        state={state}
        setState={update}
        saving={saving}
        refresh={() => void refresh()}
        operation={operation}
        signOut={async () => {
          if (busy.current || closing.current)
            throw new Error("Wait for the current action to finish.");
          closing.current = true;
          try {
            if (!(await flush()))
              throw new Error(
                "Resolve pending save errors before signing out.",
              );
            busy.current = true;
            await api("logout", {});
            generation.current += 1;
            if (timer.current) clearTimeout(timer.current);
            baseline.current = latest.current = null;
            failed.current = false;
            setSaving(false);
            setError("");
            // Refresh CSRF before exposing a new login form.
            try {
              await api("session");
            } finally {
              setAuthenticated(false);
              setView(null);
            }
          } finally {
            busy.current = false;
            closing.current = false;
          }
        }}
      />
    </>
  );
}
