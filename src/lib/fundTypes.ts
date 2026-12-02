// Shapes shared by the Bun server (src/server/) and the React pages.

export type Role = "Owner" | "Admin" | "Treasurer" | "Member";
export type Frequency = "Weekly" | "Monthly";

export const ROLES: Role[] = ["Owner", "Admin", "Treasurer", "Member"];
export const FREQUENCIES: Frequency[] = ["Weekly", "Monthly"];

export interface User {
  id: number;
  username: string;
  name: string;
  email: string;
}

/** One fund as shown on the Groups page, the calendar and in reminders. */
export interface FundSummary {
  id: number;
  name: string;
  code: string;
  quota: number;
  contributed: number;
  frequency: Frequency;
  startDate: string; // ISO date of the first scheduled contribution
  targetDate: string; // ISO date of the trip
  nextContribution: string | null; // next scheduled date on or after today, null when none are left
  paymentsLeft: number;
  memberCount: number;
  role: Role; // the signed-in user's role
  yourQuota: number;
  yourContributed: number;
  yourPerPayment: number; // what you still owe, split over the payments left
}

export interface FundMember {
  userId: number;
  name: string;
  username: string;
  role: Role;
  contributed: number;
}

export interface Contribution {
  id: number;
  userId: number;
  name: string;
  amount: number;
  createdAt: string; // ISO timestamp (UTC)
  recordedBy: string | null; // set when someone else logged it for this member
}

export interface FundDetail extends FundSummary {
  members: FundMember[];
  contributions: Contribution[]; // newest first
}

// Who may do what. The server enforces these; the UI only uses them to hide buttons.
export const canManage = (role: Role) => role === "Owner" || role === "Admin";
export const canRecordForOthers = (role: Role) => role !== "Member";

/** Roles `actor` may give to someone who currently has role `target`. Empty when they can't change it. */
export function assignableRoles(actor: Role, target: Role): Role[] {
  if (target === "Owner") return [];
  // Giving "Owner" hands over ownership; the old Owner becomes an Admin.
  if (actor === "Owner") return ["Owner", "Admin", "Treasurer", "Member"];
  if (actor === "Admin" && target !== "Admin") return ["Treasurer", "Member"];
  return [];
}

export function canKick(actor: Role, target: Role): boolean {
  if (target === "Owner") return false;
  if (actor === "Owner") return true;
  return actor === "Admin" && target !== "Admin";
}

export const percent = (part: number, whole: number) =>
  whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
