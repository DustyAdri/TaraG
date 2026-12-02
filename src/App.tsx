import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "./components/AppLayout";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { api, setUnauthorizedHandler } from "./lib/api";
import type { User } from "./lib/fundTypes";
import { navigate, useRoute, type Route } from "./lib/router";
import { SessionProvider } from "./lib/session";
import { useTheme } from "./lib/theme";
import { CalendarPage } from "./pages/CalendarPage";
import { DashboardPage } from "./pages/DashboardPage";
import { FundsPage } from "./pages/FundsPage";
import { GroupsPage } from "./pages/GroupsPage";
import { LoginPage } from "./pages/LoginPage";
import { PlannerPage } from "./pages/PlannerPage";

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case "dashboard":
      return <DashboardPage />;
    case "groups":
      return <GroupsPage />;
    case "funds":
      return <FundsPage id={route.id} />;
    case "calendar":
      return <CalendarPage />;
    case "planner":
      return <PlannerPage />;
    default:
      return (
        <div className="card empty-card">
          <h2>Page not found</h2>
          <p>That page doesn't exist.</p>
          <a className="btn btn-primary" href="#/dashboard">
            Go to Dashboard
          </a>
        </div>
      );
  }
}

export function App() {
  const route = useRoute();
  // undefined while we ask the server who is signed in.
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [theme, setTheme] = useTheme();

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    api.me().then(setUser, () => setUser(null));
  }, []);

  // Signed-out visitors go to the login page; signed-in ones skip it.
  useEffect(() => {
    if (user === undefined) return;
    if (!user && route.name !== "login") navigate("/login");
    if (user && route.name === "login") navigate("/dashboard");
  }, [user, route.name]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route.name]);

  const logout = useCallback(() => {
    api.logout().catch(() => {});
    setUser(null);
  }, []);

  if (user === undefined) {
    return (
      <div className="boot-screen" role="status">
        TaraG!
      </div>
    );
  }

  if (!user || route.name === "login") {
    return <LoginPage onLogin={setUser} />;
  }

  return (
    <SessionProvider user={user} logout={logout}>
      <AppLayout route={route} theme={theme} onThemeChange={setTheme} onLogout={logout}>
        <ErrorBoundary resetKey={window.location.hash}>
          <Page route={route} />
        </ErrorBoundary>
      </AppLayout>
    </SessionProvider>
  );
}
