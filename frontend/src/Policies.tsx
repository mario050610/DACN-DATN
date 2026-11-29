import { useEffect, useState } from "react"

import { useDemoStore } from "./DemoStore"

import {
  policiesApi,
  type Policy,
  type PolicyRevision,
  type Suggestion,
} from "./policiesApi"

import { lifeField as field, lifeButton as button } from "./lifecycleUi"

const panel = "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"

const categories: Record<string, string> = {
  general: "Chung",
  privacy: "Quyền riêng tư",
  preorder: "Đặt trước",
  production: "Sản xuất",
  payment: "Thanh toán",
  community: "Cộng đồng",
}

const statusLabels: Record<string, string> = {
  new: "Mới gửi",
  reviewing: "Đang xem xét",
  resolved: "Đã phản hồi",
  rejected: "Chưa áp dụng",
}

const time = (s: string) => new Date(s).toLocaleString("vi-VN")

const empty = {
  title: "",
  summary: "",
  body: "",
  category: "general",
  status: "published" as "draft" | "published",
}

export default function Policies({
  manage = false,
  initialId = "",
}: {
  manage?: boolean
  initialId?: string
}) {
  const { state } = useDemoStore()
  const role = state.session?.role

  const isAdmin = manage && role === "admin",
    canContribute = role === "customer" || role === "seller"

  const [items, setItems] = useState<Policy[]>([]),
    [selected, setSelected] = useState(initialId),
    [refresh, setRefresh] = useState(0)

  const [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("")

  const [query, setQuery] = useState(""),
    [archived, setArchived] = useState(false),
    [editing, setEditing] = useState(false),
    [editId, setEditId] = useState("")

  const [form, setForm] = useState(empty),
    [editVersion, setEditVersion] = useState(0),
    [busy, setBusy] = useState(false),
    [deleting, setDeleting] = useState(false)

  const [comments, setComments] = useState<{
      items: Suggestion[]
      total: number
      page: number
      pageSize: number
    } | null>(null),
    [page, setPage] = useState(1),
    [commentError, setCommentError] = useState("")

  const [content, setContent] = useState(""),
    [kind, setKind] = useState("suggestion"),
    [history, setHistory] = useState<PolicyRevision[] | null>(null),
    [showHistory, setShowHistory] = useState(false)

  const current = items.find((p) => p.id === selected)

  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    setError("")

    void policiesApi<{ items: Policy[] }>(
      isAdmin ? "?manage=true" : "",
      undefined,
      undefined,
      abort.signal,
    )
      .then((d) => {
        setItems(d.items)
        setSelected((id) => id || d.items.find((p) => !p.deleted_at)?.id || "")
      })
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!abort.signal.aborted) setLoading(false)
      })

    return () => abort.abort()
  }, [isAdmin, refresh, state.session?.userId])

  useEffect(() => {
    setContent("")
    setPage(1)
    setDeleting(false)
    setShowHistory(false)
    setHistory(null)
    setEditing(false)
    setNotice("")
  }, [selected])

  useEffect(() => {
    setComments(null)
    setCommentError("")

    if (
      !current ||
      !state.session ||
      (!isAdmin && (current.deleted_at || current.status !== "published"))
    )
      return

    const abort = new AbortController()

    void policiesApi<{
      items: Suggestion[]
      total: number
      page: number
      pageSize: number
    }>(
      `/${current.id}/suggestions?page=${page}`,
      undefined,
      undefined,
      abort.signal,
    )
      .then(setComments)
      .catch((e) => {
        if (!abort.signal.aborted) setCommentError(e.message)
      })

    return () => abort.abort()
  }, [
    selected,
    page,
    refresh,
    isAdmin,
    state.session?.userId,
    current?.version,
  ])

  useEffect(() => {
    setHistory(null)
    if (!isAdmin || !showHistory || !selected) return

    const abort = new AbortController()

    void policiesApi<{ items: PolicyRevision[] }>(
      `/${selected}/history`,
      undefined,
      undefined,
      abort.signal,
    )
      .then((d) => setHistory(d.items))
      .catch((e) => {
        if (!abort.signal.aborted) setError(e.message)
      })

    return () => abort.abort()
  }, [selected, showHistory, isAdmin, refresh])

  async function mutate(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await action()
      setNotice(success)
      setRefresh((r) => r + 1)
      return true
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được.")
      return false
    } finally {
      setBusy(false)
    }
  }

  function edit(p?: Policy) {
    setEditing(true)
    setEditId(p?.id || "")
    setEditVersion(p?.version || 0)
    setForm(
      p
        ? {
            title: p.title,
            summary: p.summary,
            body: p.body,
            category: p.category,
            status: p.status,
          }
        : { ...empty },
    )
    setDeleting(false)
  }

  const filtered = items.filter(
    (p) =>
      (archived || !p.deleted_at) &&
      (p.title + " " + p.summary)
        .toLocaleLowerCase("vi")
        .includes(query.toLocaleLowerCase("vi")),
  )

  return (
    <section className="space-y-6" aria-label="Chính sách PREORA">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-bold">
            {isAdmin ? "Quản lý chính sách" : "Chính sách PREORA"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-500">
            {isAdmin
              ? "Thêm, sửa, công bố, xóa chính sách và tiếp nhận ý kiến. Lịch sử phiên bản được giữ lại."
              : "Đọc nội dung đang công bố và gửi ý kiến để quản trị viên xem xét."}
          </p>
        </div>
        {isAdmin && (
          <button className={button} onClick={() => edit()}>
            Thêm chính sách
          </button>
        )}
      </div>
      <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Môi trường prototype: thanh toán mô phỏng. Nội dung chính sách không tự
        thay đổi quy tắc xử lý giao dịch trong code.
      </p>
      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700"
        >
          {error}{" "}
          <button
            onClick={() => setRefresh((r) => r + 1)}
            className="underline"
          >
            Tải lại
          </button>
        </div>
      )}
      {notice && (
        <p
          role="status"
          className="rounded-xl bg-teal-50 p-4 text-sm text-teal-800"
        >
          {notice}
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className={panel + " space-y-4"}>
          <label className="block text-sm font-semibold">
            Tìm chính sách
            <input
              className={field}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nhập tiêu đề…"
            />
          </label>
          {isAdmin && (
            <label className="flex gap-2 text-sm">
              <input
                type="checkbox"
                checked={archived}
                onChange={(e) => setArchived(e.target.checked)}
              />
              Hiện chính sách đã xóa
            </label>
          )}
          {loading ? (
            <p role="status">Đang tải chính sách…</p>
          ) : filtered.length ? (
            filtered.map((p) => (
              <button
                key={p.id}
                className={
                  "block w-full rounded-xl border p-3 text-left " +
                  (p.id === selected
                    ? "border-teal-400 bg-teal-50"
                    : "border-slate-200")
                }
                onClick={() => {
                  if (!busy) setSelected(p.id)
                }}
              >
                <strong className="block text-sm">{p.title}</strong>
                <span className="mt-1 block text-xs text-slate-500">
                  v{p.version} ·{" "}
                  {p.deleted_at
                    ? "Đã xóa"
                    : p.status === "draft"
                      ? "Bản nháp"
                      : "Đã công bố"}
                </span>
              </button>
            ))
          ) : (
            <p className="text-sm text-slate-500">Không tìm thấy chính sách.</p>
          )}
        </aside>
        <div className="min-w-0 space-y-5">
          {editing && isAdmin ? (
            <form
              className={panel + " space-y-4"}
              onSubmit={(e) => {
                e.preventDefault()
                void (async () => {
                  if (
                    await mutate(
                      async () => {
                        const p = await policiesApi<Policy>(
                          editId ? "/" + editId : "",
                          editId
                            ? { ...form, expectedVersion: editVersion }
                            : form,
                          editId ? "PUT" : "POST",
                        )
                        setSelected(p.id)
                      },
                      editId ? "Đã lưu phiên bản mới." : "Đã thêm chính sách.",
                    )
                  )
                    setEditing(false)
                })()
              }}
            >
              <h2 className="text-xl font-bold">
                {editId ? "Chỉnh sửa chính sách" : "Thêm chính sách mới"}
              </h2>
              <label className="block text-sm font-semibold">
                Tiêu đề *
                <input
                  required
                  minLength={3}
                  maxLength={180}
                  className={field}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </label>
              <label className="block text-sm font-semibold">
                Tóm tắt *
                <textarea
                  required
                  minLength={3}
                  maxLength={500}
                  className={field}
                  value={form.summary}
                  onChange={(e) =>
                    setForm({ ...form, summary: e.target.value })
                  }
                />
              </label>
              <label className="block text-sm font-semibold">
                Nội dung *
                <textarea
                  required
                  minLength={20}
                  maxLength={30000}
                  rows={12}
                  className={field}
                  value={form.body}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  Nhóm
                  <select
                    className={field}
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value })
                    }
                  >
                    {Object.entries(categories).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm">
                  Trạng thái
                  <select
                    className={field}
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as "published" | "draft",
                      })
                    }
                  >
                    <option value="published">Công bố</option>
                    <option value="draft">Bản nháp</option>
                  </select>
                </label>
              </div>
              <div className="flex gap-3">
                <button disabled={busy} className={button}>
                  {busy ? "Đang lưu…" : "Lưu chính sách"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  className={button}
                  onClick={() => setEditing(false)}
                >
                  Hủy
                </button>
              </div>
            </form>
          ) : current ? (
            <>
              <article className={panel}>
                <p className="text-xs font-semibold text-teal-700">
                  {categories[current.category]} · Phiên bản {current.version} ·{" "}
                  {current.deleted_at
                    ? "Đã xóa"
                    : current.status === "draft"
                      ? "Bản nháp"
                      : "Đã công bố"}
                </p>
                <h2 className="mt-3 text-2xl font-bold">{current.title}</h2>
                <p className="mt-3 text-sm text-slate-500">
                  Cập nhật {time(current.updated_at)}
                </p>
                <p className="mt-5 font-medium">{current.summary}</p>
                <div className="mt-5 whitespace-pre-wrap break-words text-sm leading-7 text-slate-700">
                  {current.body}
                </div>
                {isAdmin && (
                  <div className="mt-6 flex flex-wrap gap-3">
                    {!current.deleted_at && (
                      <>
                        <button
                          disabled={busy}
                          className={button}
                          onClick={() => edit(current)}
                        >
                          Chỉnh sửa
                        </button>
                        <button
                          disabled={busy}
                          className={button + " text-rose-700"}
                          onClick={() => setDeleting(true)}
                        >
                          Xóa chính sách
                        </button>
                      </>
                    )}
                    <button
                      disabled={busy}
                      className={button}
                      onClick={() => setShowHistory(!showHistory)}
                    >
                      Lịch sử phiên bản
                    </button>
                  </div>
                )}
                {deleting && (
                  <div className="mt-4 rounded-xl border border-rose-200 p-4">
                    <p className="text-sm">
                      Xóa “{current.title}” khỏi trang công khai? Lịch sử và góp
                      ý vẫn được giữ cho quản trị viên.
                    </p>
                    <div className="mt-3 flex gap-3">
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() =>
                          void mutate(
                            () =>
                              policiesApi(
                                "/" + current.id,
                                { expectedVersion: current.version },
                                "DELETE",
                              ),
                            "Đã xóa chính sách khỏi danh sách công khai.",
                          ).then((ok) => {
                            if (ok) setDeleting(false)
                          })
                        }
                      >
                        Xác nhận xóa
                      </button>
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => setDeleting(false)}
                      >
                        Giữ lại
                      </button>
                    </div>
                  </div>
                )}
              </article>
              {showHistory && isAdmin && (
                <section className={panel}>
                  <h3 className="font-bold">Lịch sử phiên bản</h3>
                  {history ? (
                    history.map((r) => (
                      <details key={r.version} className="mt-3 border-t pt-3">
                        <summary className="cursor-pointer text-sm">
                          v{r.version} · {r.action} · {time(r.at)}
                        </summary>
                        <h4 className="mt-3 font-semibold">
                          {r.snapshot.title}
                        </h4>
                        <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">
                          {r.snapshot.body}
                        </p>
                      </details>
                    ))
                  ) : (
                    <p>Đang tải lịch sử…</p>
                  )}
                </section>
              )}
              <section className={panel + " space-y-4"}>
                <h3 className="text-xl font-bold">
                  {isAdmin ? "Ý kiến đóng góp" : "Ý kiến của bạn"}
                </h3>
                <p className="text-sm text-slate-500">
                  Góp ý chỉ người gửi và quản trị viên xem được; không nhập
                  thông tin nhạy cảm.
                </p>
                {canContribute &&
                  current.status === "published" &&
                  !current.deleted_at && (
                    <form
                      className="space-y-3"
                      onSubmit={(e) => {
                        e.preventDefault()
                        void mutate(
                          () =>
                            policiesApi(`/${current.id}/suggestions`, {
                              content,
                              kind,
                              policyVersion: current.version,
                            }),
                          "Đã gửi ý kiến tới quản trị viên.",
                        ).then((ok) => {
                          if (ok) {
                            setContent("")
                            setPage(1)
                          }
                        })
                      }}
                    >
                      <label className="block text-sm">
                        Loại ý kiến
                        <select
                          className={field}
                          value={kind}
                          onChange={(e) => setKind(e.target.value)}
                        >
                          <option value="suggestion">Đề xuất điều chỉnh</option>
                          <option value="question">Câu hỏi</option>
                        </select>
                      </label>
                      <label className="block text-sm font-semibold">
                        Nội dung góp ý *
                        <textarea
                          required
                          minLength={10}
                          maxLength={3000}
                          rows={4}
                          className={field}
                          value={content}
                          onChange={(e) => setContent(e.target.value)}
                        />
                      </label>
                      <button disabled={busy} className={button}>
                        Gửi góp ý
                      </button>
                    </form>
                  )}
                {!state.session && (
                  <a className={button} href="#login">
                    Đăng nhập Customer/Người bán để góp ý
                  </a>
                )}
                {role === "partner" && (
                  <p className="text-sm text-slate-500">
                    Đối tác có thể đọc chính sách. Chức năng góp ý dành cho
                    khách hàng và người bán.
                  </p>
                )}
                {commentError && (
                  <p role="alert" className="text-sm text-rose-700">
                    {commentError}{" "}
                    <button
                      className="underline"
                      onClick={() => setRefresh((r) => r + 1)}
                    >
                      Thử lại
                    </button>
                  </p>
                )}
                {state.session && !comments && !commentError && (
                  <p role="status">Đang tải ý kiến…</p>
                )}
                {comments && (
                  <>
                    <p className="text-sm text-slate-500">
                      {comments.total} ý kiến {isAdmin ? "" : "của bạn"}
                    </p>
                    {comments.items.map((c) => (
                      <article
                        key={c.id}
                        className="space-y-3 rounded-xl border border-slate-200 p-4"
                      >
                        <p className="text-sm font-semibold">
                          {isAdmin
                            ? `${c.name} · ${
                                c.role === "seller" ? "Người bán" : "Khách hàng"
                              } · `
                            : ""}
                          {statusLabels[c.status]} · Chính sách v
                          {c.policy_version}
                        </p>
                        <p className="text-xs text-slate-500">
                          {time(c.created_at)} ·{" "}
                          {c.kind === "question" ? "Câu hỏi" : "Đề xuất"}
                        </p>
                        <p className="whitespace-pre-wrap break-words text-sm leading-6">
                          {c.content}
                        </p>
                        {c.reply && (
                          <div className="rounded-lg bg-teal-50 p-3 text-sm">
                            <strong>Phản hồi quản trị viên</strong>
                            <p className="mt-2 whitespace-pre-wrap break-words">
                              {c.reply}
                            </p>
                            <p className="mt-2 text-xs text-slate-500">
                              {time(c.updated_at)}
                            </p>
                          </div>
                        )}
                        {isAdmin && (
                          <form
                            className="space-y-3 border-t pt-3"
                            onSubmit={(e) => {
                              e.preventDefault()
                              const f = new FormData(e.currentTarget)
                              void mutate(
                                () =>
                                  policiesApi(
                                    `/${current.id}/suggestions/${c.id}`,
                                    {
                                      reply: f.get("reply"),
                                      status: f.get("status"),
                                    },
                                    "PUT",
                                  ),
                                "Đã lưu phản hồi.",
                              )
                            }}
                          >
                            <label className="block text-sm">
                              Trạng thái xử lý
                              <select
                                name="status"
                                className={field}
                                defaultValue={
                                  c.status === "new" ? "reviewing" : c.status
                                }
                              >
                                <option value="reviewing">Đang xem xét</option>
                                <option value="resolved">Đã phản hồi</option>
                                <option value="rejected">Chưa áp dụng</option>
                              </select>
                            </label>
                            <label className="block text-sm">
                              Phản hồi *
                              <textarea
                                name="reply"
                                required
                                minLength={3}
                                maxLength={3000}
                                defaultValue={c.reply}
                                className={field}
                              />
                            </label>
                            <button disabled={busy} className={button}>
                              Lưu phản hồi
                            </button>
                          </form>
                        )}
                      </article>
                    ))}
                    {!comments.items.length && (
                      <p className="text-sm text-slate-500">
                        Chưa có ý kiến đóng góp.
                      </p>
                    )}
                    <div className="flex items-center gap-3 text-sm">
                      <button
                        className={button}
                        disabled={page <= 1 || busy}
                        onClick={() => setPage((p) => p - 1)}
                      >
                        Trước
                      </button>
                      <span>
                        Trang {comments.page}/
                        {Math.max(
                          1,
                          Math.ceil(comments.total / comments.pageSize),
                        )}
                      </span>
                      <button
                        className={button}
                        disabled={
                          page * comments.pageSize >= comments.total || busy
                        }
                        onClick={() => setPage((p) => p + 1)}
                      >
                        Sau
                      </button>
                    </div>
                  </>
                )}
              </section>
            </>
          ) : (
            !loading && (
              <p className={panel}>
                Chính sách không còn được công bố hoặc chưa được chọn. Chọn một
                chính sách trong danh sách.
              </p>
            )
          )}
        </div>
      </div>
    </section>
  )
}
