import { useState, type FormEvent, type InputHTMLAttributes } from "react";
import { api, errorMessage } from "../lib/api";
import type { User } from "../lib/fundTypes";

type Mode = "login" | "signup";

/** Figure 1: log in or create an account over the landscape. */
export function LoginPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [mode, setMode] = useState<Mode>("login");
  const [form, setForm] = useState({ name: "", username: "", email: "", password: "", confirm: "" });
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const switchMode = () => {
    setMode((m) => (m === "login" ? "signup" : "login"));
    setMessage("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!form.username.trim() || !form.password) {
      setMessage("Please enter your username and password.");
      return;
    }
    if (mode === "signup") {
      if (!form.name.trim() || !form.email.trim()) {
        setMessage("Please fill in every field.");
        return;
      }
      if (form.password !== form.confirm) {
        setMessage("The passwords don't match.");
        return;
      }
    }
    setBusy(true);
    setMessage("");
    try {
      const user =
        mode === "login"
          ? await api.login(form.username.trim(), form.password)
          : await api.signup({
              name: form.name.trim(),
              username: form.username.trim(),
              email: form.email.trim(),
              password: form.password,
            });
      onLogin(user);
    } catch (err) {
      setMessage(errorMessage(err));
      setBusy(false);
    }
  };

  const signup = mode === "signup";

  return (
    <div className="login-page">
      <LoginScenery />
      <form className="login-card" onSubmit={submit} noValidate aria-busy={busy}>
        <h1 className="login-title">TaraG!</h1>
        {signup && (
          <>
            <Field id="signup-name" label="Full name" autoComplete="name" value={form.name} onChange={set("name")} />
            <Field
              id="signup-email"
              label="Email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={set("email")}
            />
          </>
        )}
        <Field id="login-username" label="Username" autoComplete="username" value={form.username} onChange={set("username")} />
        <Field
          id="login-password"
          label="Password"
          type="password"
          autoComplete={signup ? "new-password" : "current-password"}
          value={form.password}
          onChange={set("password")}
        />
        {signup && (
          <Field
            id="signup-confirm"
            label="Confirm password"
            type="password"
            autoComplete="new-password"
            value={form.confirm}
            onChange={set("confirm")}
          />
        )}
        <p className="login-message" role="alert">
          {message}
        </p>
        <button type="submit" className="login-button" disabled={busy}>
          {busy ? "Please wait…" : signup ? "Create account" : "Login"}
        </button>
        <button type="button" className="login-link" onClick={switchMode}>
          {signup ? "Have an account? Log in" : "Sign up here!"}
        </button>
      </form>
    </div>
  );
}

function Field({
  id,
  label,
  ...rest
}: { id: string; label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <>
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="login-input" placeholder={label} {...rest} />
    </>
  );
}

/** Sky, clouds and rolling hills drawn in SVG (stands in for the landscape photo). */
function LoginScenery() {
  return (
    <svg className="login-scenery" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2f78d0" />
          <stop offset="0.45" stopColor="#6fb0ea" />
          <stop offset="0.62" stopColor="#cfe6f4" />
        </linearGradient>
        <linearGradient id="field" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8cc63f" />
          <stop offset="1" stopColor="#4f9a1f" />
        </linearGradient>
        <filter id="soft" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
        <filter id="blur-trees">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <rect width="1440" height="900" fill="url(#sky)" />
      <g fill="#fff" filter="url(#soft)" opacity="0.92">
        <ellipse cx="700" cy="120" rx="190" ry="45" />
        <ellipse cx="620" cy="140" rx="120" ry="35" />
        <ellipse cx="820" cy="150" rx="130" ry="32" />
        <ellipse cx="270" cy="100" rx="70" ry="20" />
        <ellipse cx="1260" cy="110" rx="110" ry="28" />
      </g>
      <path d="M0 470 C 220 400 420 420 640 460 S 1100 420 1440 440 V900 H0z" fill="#557b2a" />
      <g filter="url(#blur-trees)">
        {TREES.map(([x, y, r, c], i) => (
          <circle key={i} cx={x} cy={y} r={r} fill={c} />
        ))}
      </g>
      <path d="M0 560 C 300 500 520 600 820 560 S 1250 500 1440 540 V900 H0z" fill="#7ab231" />
      <path d="M0 640 C 380 590 760 680 1100 640 S 1380 610 1440 620 V900 H0z" fill="url(#field)" />
    </svg>
  );
}

const TREE_COLORS = ["#2f5d1a", "#3d6e1f", "#6b8f22", "#a7a52a", "#c9b23a", "#4f7a1d"];
const TREES: [number, number, number, string][] = Array.from({ length: 140 }, (_, i) => {
  const x = (i * 53) % 1480;
  const y = 455 + ((i * 37) % 85);
  const r = 22 + ((i * 29) % 30);
  return [x, y, r, TREE_COLORS[i % TREE_COLORS.length]!];
});
