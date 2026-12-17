// Browser-side client for the accounts and funds API. The session cookie is
// sent automatically (same origin), so there's no token to handle here.
import type { FundDetail, FundSummary, Frequency, Role, User } from "./fundTypes";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

let onUnauthorized: () => void = () => {};
/** Called whenever the server says the session is gone, so the app can show the login page. */
export const setUnauthorizedHandler = (fn: () => void) => {
  onUnauthorized = fn;
};

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "We couldn't reach Tara, G!. Check your internet connection and try again.");
  }

  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth/")) onUnauthorized();
    throw new ApiError(res.status, data.error || "Something went wrong. Please try again.");
  }
  return data as T;
}

export interface NewFund {
  name: string;
  quota: number;
  frequency: Frequency;
  startDate: string;
  targetDate: string;
}

export const api = {
  /** The signed-in user, or null when nobody is. */
  me: () =>
    request<{ user: User }>("GET", "/api/auth/me").then(
      (r) => r.user,
      (err) => {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      },
    ),
  login: (username: string, password: string) =>
    request<{ user: User }>("POST", "/api/auth/login", { username, password }).then((r) => r.user),
  signup: (data: { name: string; username: string; email: string; password: string }) =>
    request<{ user: User }>("POST", "/api/auth/signup", data).then((r) => r.user),
  logout: () => request("POST", "/api/auth/logout"),

  funds: () => request<{ funds: FundSummary[] }>("GET", "/api/funds").then((r) => r.funds),
  fund: (id: string) => request<{ fund: FundDetail }>("GET", `/api/funds/${id}`).then((r) => r.fund),
  createFund: (data: NewFund) => request<{ id: string }>("POST", "/api/funds", data).then((r) => r.id),
  joinFund: (code: string) => request<{ id: string }>("POST", "/api/funds/join", { code }).then((r) => r.id),
  updateFund: (id: string, data: { quota?: number; targetDate?: string }) =>
    request("PATCH", `/api/funds/${id}`, data),
  deleteFund: (id: string) => request("DELETE", `/api/funds/${id}`),
  leaveFund: (id: string) => request("POST", `/api/funds/${id}/leave`),
  addContribution: (id: string, amount: number, userId?: string) =>
    request("POST", `/api/funds/${id}/contributions`, { amount, userId }),
  deleteContribution: (id: string, contributionId: string) =>
    request("DELETE", `/api/funds/${id}/contributions/${contributionId}`),
  setRole: (id: string, userId: string, role: Role) => request("PATCH", `/api/funds/${id}/members/${userId}`, { role }),
  kick: (id: string, userId: string) => request("DELETE", `/api/funds/${id}/members/${userId}`),
};

export const errorMessage = (err: unknown) =>
  err instanceof Error ? err.message : "Something went wrong. Please try again.";
