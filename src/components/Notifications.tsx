import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { formatLongDate, formatPeso, parseDate, toISO } from "../lib/format";
import type { FundSummary } from "../lib/fundTypes";
import { useSession } from "../lib/session";
import { BellIcon } from "./Icons";

interface Reminder {
  key: string;
  fundId: number;
  text: string;
  when: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const daysUntil = (iso: string, today: Date) => Math.round((parseDate(iso).getTime() - parseDate(toISO(today)).getTime()) / DAY_MS);
const inDays = (n: number) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : `In ${n} days`);

/** Payments due within a week (if you still owe), and trips within a month. */
function reminders(funds: FundSummary[]): Reminder[] {
  const today = new Date();
  const list: Reminder[] = [];
  for (const f of funds) {
    if (f.nextContribution && f.yourContributed < f.yourQuota) {
      const d = daysUntil(f.nextContribution, today);
      if (d <= 7) {
        list.push({
          key: `pay-${f.id}`,
          fundId: f.id,
          text: `${formatPeso(f.yourPerPayment)} due for ${f.name}`,
          when: `${inDays(d)} · ${formatLongDate(parseDate(f.nextContribution))}`,
        });
      }
    }
    const trip = daysUntil(f.targetDate, today);
    if (trip >= 0 && trip <= 30) {
      list.push({ key: `trip-${f.id}`, fundId: f.id, text: `${f.name} trip is coming up!`, when: inDays(trip) });
    }
  }
  return list;
}

export function Notifications({ onNavigate }: { onNavigate: () => void }) {
  const { funds } = useSession();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({});
  const items = reminders(funds ?? []);

  // The sidebar clips overflow, so the panel is drawn on <body>, just above the bell.
  const toggle = () => {
    const rect = wrap.current?.getBoundingClientRect();
    if (rect) {
      const width = Math.min(300, window.innerWidth - 16);
      setPos({
        left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
        bottom: window.innerHeight - rect.top + 8,
        width,
      });
    }
    setOpen((o) => !o);
  };

  // Close on Escape or a click outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!wrap.current?.contains(t) && !panel.current?.contains(t)) setOpen(false);
    };
    const close = () => setOpen(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <div className="notif-wrap" ref={wrap}>
      <button
        type="button"
        className="icon-btn"
        aria-label={`Notifications${items.length ? ` (${items.length})` : ""}`}
        title="Notifications"
        aria-expanded={open}
        aria-controls="notif-panel"
        onClick={toggle}
      >
        <BellIcon size={16} />
        {items.length > 0 && <span className="notif-dot" aria-hidden="true" />}
      </button>
      {open &&
        createPortal(
        <div ref={panel} className="notif-panel card" id="notif-panel" role="region" aria-label="Notifications" style={pos}>
          <p className="eyebrow">Reminders</p>
          {items.length === 0 ? (
            <p className="tiny muted">You're all caught up. No payments due this week.</p>
          ) : (
            <ul>
              {items.map((r) => (
                <li key={r.key}>
                  <a
                    href={`#/funds/${r.fundId}`}
                    onClick={() => {
                      setOpen(false);
                      onNavigate();
                    }}
                  >
                    <span>{r.text}</span>
                    <span className="tiny muted block">{r.when}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>,
          document.body,
        )}
    </div>
  );
}
