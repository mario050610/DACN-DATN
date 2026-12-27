import {apiErrorMessage} from "./apiErrors";
﻿export type Account = { id: string; name: string; email: string; role: "customer" | "seller" | "admin" | "partner"; two_factor_enabled: boolean };
export type AuthResult = { user?: Account; requires_two_factor?: boolean; challenge?: string; recovery_codes?: string[]; secret?: string; uri?: string };
export async function authApi(path: string, body?: unknown): Promise<AuthResult> {
  const check = path === "me" && body === undefined;
  let response: Response;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await fetch('/api/auth/' + path, {
        method: body === undefined ? "GET" : "POST", credentials: "same-origin",
        signal: check ? AbortSignal.timeout(20000) : undefined,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!check || response.status < 500 || attempt >= 3) break;
    } catch {
      if (!check || attempt >= 3) throw new Error("Máy chủ đang phản hồi chậm. Vui lòng thử lại.");
    }
    await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)));
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(apiErrorMessage(data.detail,"Không thể xử lý yêu cầu tài khoản. Kiểm tra thông tin và thử lại."));
  return data;
}
