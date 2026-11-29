import { apiErrorMessage } from "./services/apiErrors"
export type Policy = {
  id: string
  title: string
  summary: string
  body: string
  category: string
  status: "draft" | "published"
  version: number
  created_at: string
  updated_at: string
  deleted_at: string | null
}
export type Suggestion = {
  id: string
  policy_version: number
  kind: string
  content: string
  status: string
  reply: string
  created_at: string
  updated_at: string
  name: string
  role: string
}
export type PolicyRevision = {
  version: number
  actor: string
  action: string
  at: string
  snapshot: Policy
}
export async function policiesApi<T>(
  path = "",
  body?: unknown,
  method?: string,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch("/api/policies" + path, {
    credentials: "same-origin",
    cache: "no-store",
    method: method || (body === undefined ? "GET" : "POST"),
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok)
    throw new Error(
      apiErrorMessage(
        d.detail,
        "Không tải hoặc lưu được chính sách. Vui lòng thử lại.",
      ),
    )
  return d
}
