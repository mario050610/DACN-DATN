import type {DemoState} from './DemoStore';
export type LifecycleState={revision:number;state?:DemoState;unchanged?:boolean;result?:any};
export class LifecycleError extends Error {constructor(message:string,public status:number,public revisionConflict=false){super(message);}}
export async function lifecycle<T = any>(path: string, body?: unknown): Promise<T> {
  const r = await fetch('/api/lifecycle' + path, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal: body === undefined ? AbortSignal.timeout(20000) : undefined,
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => null);
  if (!r.ok || !data) {
    const message = typeof data?.detail === 'string'
      ? data.detail
      : r.ok || r.status >= 500
        ? "Backend phản hồi chậm hoặc gián đoạn. Hãy kiểm tra dữ liệu sau khi trang đồng bộ lại."
        : 'Dữ liệu gửi lên không hợp lệ (HTTP ' + r.status + ').';
    throw new LifecycleError(message, r.status, r.status === 409 && r.headers.get('X-PREORA-Conflict') === 'revision');
  }
  return data;
}
