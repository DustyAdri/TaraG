import { useState, type FormEvent } from "react";
import { api } from "../lib/api";
import { toISO } from "../lib/format";
import { FREQUENCIES, type Frequency } from "../lib/fundTypes";
import { navigate } from "../lib/router";
import { useSession } from "../lib/session";
import { FormError, Modal, useAction } from "./Modal";

export type StartMode = "create" | "join";

interface Props {
  mode: StartMode | null; // null = closed
  onModeChange: (mode: StartMode) => void;
  onClose: () => void;
}

/** "Create a sinking fund" and "Join with a group code", as two tabs of one dialog. */
export function StartFundModal({ mode, onModeChange, onClose }: Props) {
  return (
    <Modal open={mode !== null} title={mode === "join" ? "Join a sinking fund" : "Create a sinking fund"} onClose={onClose}>
      <div className="tabs" role="tablist" aria-label="Create or join">
        <button type="button" role="tab" aria-selected={mode === "create"} onClick={() => onModeChange("create")}>
          Create fund
        </button>
        <button type="button" role="tab" aria-selected={mode === "join"} onClick={() => onModeChange("join")}>
          Enter group code
        </button>
      </div>
      {mode === "join" ? <JoinForm onDone={onClose} /> : <CreateForm onDone={onClose} />}
    </Modal>
  );
}

const plusDays = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toISO(d);
};

function CreateForm({ onDone }: { onDone: () => void }) {
  const { reloadFunds } = useSession();
  const { busy, error, setError, run } = useAction();
  const [form, setForm] = useState({
    name: "",
    quota: "",
    frequency: "Weekly" as Frequency,
    startDate: plusDays(0),
    targetDate: "",
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const quota = Number(form.quota);
    if (!form.name.trim()) return setError("Give the fund a name.");
    if (!Number.isInteger(quota) || quota <= 0) return setError("The group quota must be a whole number above 0.");
    if (!form.targetDate) return setError("Pick the trip's target date.");
    if (form.targetDate <= form.startDate) return setError("The target date has to be after the first contribution.");

    let id = "";
    const done = await run(async () => {
      id = await api.createFund({ ...form, name: form.name.trim(), quota });
      await reloadFunds();
    });
    if (done) {
      onDone();
      navigate(`/funds/${id}`);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <label className="field">
        <span>Fund name</span>
        <input value={form.name} onChange={set("name")} placeholder="BORACAY 27'" maxLength={40} required />
      </label>
      <label className="field">
        <span>Group quota (₱)</span>
        <input
          value={form.quota}
          onChange={set("quota")}
          inputMode="numeric"
          type="number"
          min={1}
          step={1}
          placeholder="20000"
          required
        />
        <small className="muted">The total your group wants to save. It's split evenly between members.</small>
      </label>
      <div className="field-pair">
        <label className="field">
          <span>Contributions</span>
          <select value={form.frequency} onChange={set("frequency")}>
            {FREQUENCIES.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>First contribution</span>
          <input type="date" value={form.startDate} onChange={set("startDate")} required />
        </label>
      </div>
      <label className="field">
        <span>Target date (the trip)</span>
        <input type="date" value={form.targetDate} min={plusDays(1)} onChange={set("targetDate")} required />
      </label>
      <FormError message={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? "Creating…" : "Create fund"}
      </button>
    </form>
  );
}

function JoinForm({ onDone }: { onDone: () => void }) {
  const { reloadFunds } = useSession();
  const { busy, error, setError, run } = useAction();
  const [code, setCode] = useState("");

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return setError("Enter the group code.");
    let id = "";
    const done = await run(async () => {
      id = await api.joinFund(code.trim());
      await reloadFunds();
    });
    if (done) {
      onDone();
      navigate(`/funds/${id}`);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <label className="field">
        <span>Group code</span>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="B7WXeY"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={12}
          className="code-input"
          data-autofocus
        />
        <small className="muted">Ask your barkada's fund admin for the code.</small>
      </label>
      <FormError message={error} />
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
        {busy ? "Joining…" : "Join fund"}
      </button>
    </form>
  );
}
