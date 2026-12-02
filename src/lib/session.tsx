// App-wide state for signed-in pages: the current user and their funds.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, errorMessage } from "./api";
import type { FundSummary, User } from "./fundTypes";

interface Session {
  user: User;
  logout: () => void;
  /** null while the first load is running. */
  funds: FundSummary[] | null;
  fundsError: string | null;
  reloadFunds: () => Promise<void>;
}

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ user, logout, children }: { user: User; logout: () => void; children: ReactNode }) {
  const [funds, setFunds] = useState<FundSummary[] | null>(null);
  const [fundsError, setFundsError] = useState<string | null>(null);

  const reloadFunds = useCallback(async () => {
    try {
      setFunds(await api.funds());
      setFundsError(null);
    } catch (err) {
      setFundsError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void reloadFunds();
  }, [reloadFunds, user.id]);

  return (
    <SessionContext.Provider value={{ user, logout, funds, fundsError, reloadFunds }}>{children}</SessionContext.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(SessionContext);
  if (!s) throw new Error("useSession must be used inside SessionProvider");
  return s;
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

export const firstName = (name: string) => name.split(/\s+/)[0] ?? name;
