import { MaintenanceAction } from "./Maintenance";
import { useEffect, useState } from "react";
import { api } from "./api";
import type { State, Contact, Message } from "./model";

type PageInfo = { page: number; total: number; size: number };
export function WorkspacePager({
  state,
  collection,
  load,
}: {
  state: State;
  collection: string;
  load: (path: string, data: unknown) => Promise<void>;
}) {
  const info = state.pagination?.[collection];
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!info || info.total <= info.size) return null;
  const go = async (page: number) => {
    setBusy(true);
    try {
      await load("view", { collection, page });
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pagination">
      <span>
        {collection}: {info.total.toLocaleString()} total · Page {info.page + 1}
        . Search filters this page.
      </span>
      <button
        disabled={busy || info.page === 0}
        onClick={() => void go(info.page - 1)}
      >
        Previous page
      </button>
      <button
        disabled={busy || (info.page + 1) * info.size >= info.total}
        onClick={() => void go(info.page + 1)}
      >
        Next page
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export function RecipientTable({
  kind,
  id,
  operation,
}: {
  kind: "groups" | "campaigns";
  id: string;
  operation: (path: string, data: unknown) => Promise<void>;
}) {
  const [search, setSearch] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{
    items: (Contact & {
      blocked: boolean;
      replied?: boolean;
      stopped?: boolean;
      deliveries?: {
        id: string;
        step: number;
        occurrence: number;
        status: string;
        sentAt: string | null;
        readReceiptAt?: string | null;
        imageTracking?: boolean;
        firstImageLoadAt?: string | null;
        error: string;
      }[];
    })[];
    pagination: PageInfo;
  } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      setLoading(true);
      void api<typeof data>(
        `read/${kind}/${id}/contacts?page=${page}&search=${encodeURIComponent(search)}`,
      )
        .then((value) => {
          if (live) {
            setData(value);
            setError("");
          }
        })
        .catch((e) => {
          if (live) setError(String(e));
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, kind, page, search, refresh]);
  return (
    <section className="panel">
      <div className="toolbar">
        <input
          aria-label="Search all recipients"
          placeholder="Search all recipients…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        <a href={`/api/read/${kind}/${id}/export/`} download>
          Export all contacts
        </a>
      </div>
      <button disabled={loading} onClick={() => setRefresh((n) => n + 1)}>
        Refresh status
      </button>
      {kind === "campaigns" && (
        <p>
          Delivery and bounce reports depend on the provider. A reply is shown
          separately; no report means delivery is unconfirmed.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p role="status">Loading recipients…</p>
      ) : (
        <>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Company</th>
                <th>Status</th>
                {kind === "campaigns" && <th>Email delivery</th>}
                {kind === "groups" && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {data?.items.map((c) => (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  <td>{c.email}</td>
                  <td>{c.company}</td>
                  <td>
                    {c.blocked
                      ? "Suppressed"
                      : c.replied
                        ? "Replied"
                        : c.stopped
                          ? "Stopped"
                          : "Available"}
                  </td>
                  {kind === "groups" && (
                    <td>
                      <MaintenanceAction
                        kind="contact"
                        identifier={c.id}
                        operation={operation}
                        after={() => {
                          setPage(0);
                          setRefresh((n) => n + 1);
                        }}
                      />
                    </td>
                  )}
                  {kind === "campaigns" && (
                    <td>
                      {c.deliveries?.map((d) => (
                        <div key={d.id}>
                          <strong>
                            {d.step === 0
                              ? "First email"
                              : `Follow-up ${d.step}`}{" "}
                            · {d.occurrence}
                          </strong>
                          <p>
                            {d.status}
                            {d.sentAt
                              ? ` · ${new Date(d.sentAt).toLocaleString()}`
                              : ""}
                          </p>
                          {d.imageTracking && (
                            <p>
                              {d.firstImageLoadAt
                                ? `Image loaded / possible open · ${new Date(d.firstImageLoadAt).toLocaleString()}`
                                : "No image load detected"}
                            </p>
                          )}
                          {d.readReceiptAt && (
                            <p>
                              Read receipt reported ·{" "}
                              {new Date(d.readReceiptAt).toLocaleString()}{" "}
                              (received time)
                            </p>
                          )}
                          {d.error && <small>{d.error}</small>}
                        </div>
                      ))}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {!data?.items.length && <p>No matching recipients.</p>}
        </>
      )}
      <div className="pagination">
        <span>
          {data?.pagination.total.toLocaleString() ?? 0} contacts · Page{" "}
          {(data?.pagination.page ?? page) + 1}
        </span>
        <button
          disabled={loading || page === 0}
          onClick={() => setPage((p) => p - 1)}
        >
          Previous
        </button>
        <button
          disabled={
            loading ||
            !data ||
            (data.pagination.page + 1) * data.pagination.size >=
              data.pagination.total
          }
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}

export function ConversationMessages({
  id,
  name,
}: {
  id: string;
  name: string;
}) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{
    items: Message[];
    pagination: PageInfo;
  } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = () =>
      void api<typeof data>(`read/conversations/${id}/messages?page=${page}`)
        .then((result) => {
          if (live) {
            setData(result);
            setError("");
          }
        })
        .catch((e) => {
          if (live) setError(String(e));
        });
    load();
    const timer = setInterval(load, 15000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [id, page]);
  return (
    <>
      <div className="pagination">
        <button
          disabled={
            !data || (page + 1) * data.pagination.size >= data.pagination.total
          }
          onClick={() => setPage((p) => p + 1)}
        >
          Older messages
        </button>
        <button disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          Newer messages
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="messages">
        {data ? (
          data.items.map((m) => (
            <article
              className={`message ${m.direction}`}
              key={`${m.direction}:${m.id}`}
            >
              <div>
                <strong>{m.direction === "out" ? "You" : name}</strong>
                <small>{new Date(m.time).toLocaleString()}</small>
              </div>
              <p>{m.body}</p>
              {m.direction === "out" && <small>{m.status}</small>}
            </article>
          ))
        ) : (
          <p role="status">Loading conversation…</p>
        )}
      </div>
    </>
  );
}
