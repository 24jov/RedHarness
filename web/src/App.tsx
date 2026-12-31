import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlobalShortcuts, NAV_SHORTCUT_LETTERS } from "./components/Shortcuts";
import { FindPalette } from "./components/FindPalette";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { NotFoundPage } from "./components/StatusPage";
import type { ThemeChoice } from "./components/SidebarMenu";
import type {
  FindingRecord,
  FindingsResponse,
  Report,
  ScansResponse,
  SettingsResponse,
} from "../../src/shared/contracts";
import type { PentestFindingRecord, PentestFindingsResponse } from "../../src/shared/pentest";
import { providerLabel } from "../../src/shared/providers";
import { request, errorMessage } from "./api";
import { EndpointsProvider, type EndpointInfo } from "./components/provider-icons";
import { ErrorBanner } from "./components/ui";
import {
  ActivityDrawer,
  ContextSidebar,
  ConsoleRail,
  Topbar,
  buildActivityFeed,
  type ConsoleCounts,
  type ContextItem,
  type ScopeTarget,
  type TopbarAlert,
  type TopbarModel,
} from "./components/ConsoleChrome";
import { ScansPage } from "./pages/ScansPage";
import { NewScanPage } from "./pages/NewScanPage";
import { FindingsPage } from "./pages/FindingsPage";
import { SettingsPage, SETTINGS_TABS } from "./pages/SettingsPage";
import { DashboardPage } from "./pages/DashboardPage";
import { HomePage } from "./pages/HomePage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { PentestsPage } from "./pages/pentests/PentestsPage";
import { projectOptions } from "./project-options";
import { Onboarding } from "./components/Onboarding";
import { useRequestGate } from "./use-request-gate";
import { hashParts, replaceRoute } from "./url-state";

// The upstream Pro page advertised the hosted product; RedHarness has no Pro tier.
export type Page = "home" | "dashboard" | "scans" | "findings" | "pentests" | "projects" | "settings";
const PAGES: readonly Page[] = ["dashboard", "scans", "findings", "pentests", "projects", "settings"];
function decode(value?: string) {
  if (!value) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
/** "#/" is Home, "#/chat/<id>" an open Home chat; filters ride in the hash query (url-state.ts). */
function readRoute() {
  const [page, id, sub, extra, ...rest] = hashParts().path.split("/");
  if (page === "chat") return { page: "home" as Page, id: decode(id), sub: undefined, extra: undefined, more: [] as string[], notFound: false };
  const known = !page || (PAGES as readonly string[]).includes(page);
  return {
    page: known ? ((page || "home") as Page) : "home",
    id: decode(id),
    sub: decode(sub),
    extra: decode(extra),
    // Deeper segments, such as a run's tab and finding.
    more: rest.map((segment) => decode(segment) ?? ""),
    // A non-empty first segment that is neither "chat" nor a known page is a 404.
    notFound: !known,
  };
}
export function routeHash(page: Page, id?: string, sub?: string) {
  if (page === "home") return id ? `#/chat/${encodeURIComponent(id)}` : "#/";
  return `#/${page}${id ? `/${encodeURIComponent(id)}` : ""}${id && sub ? `/${encodeURIComponent(sub)}` : ""}`;
}
export function navigate(page: Page, id?: string, sub?: string) {
  window.location.hash = routeHash(page, id, sub).slice(1);
}
export { replaceRoute };

const PAGE_LABELS: Record<Page, string> = {
  home: "Assistant",
  dashboard: "Dashboard",
  scans: "Scans",
  findings: "Findings",
  pentests: "Pentests",
  projects: "Projects",
  settings: "Settings",
};

/** A finding counts as open unless it was resolved or dismissed. */
function isOpenFinding(finding: { status?: string }): boolean {
  return finding.status !== "resolved" && finding.status !== "dismissed";
}

/** Sub-views for the secondary context sidebar of the active workspace, with live count badges. */
function contextFor(
  page: Page,
  route: { id?: string; sub?: string; extra?: string; more: string[] },
  counts: ConsoleCounts,
  hash: string,
): { title: string; subtitle: string; items: ContextItem[] } {
  const current = hash || "#/";
  const path = current.split("?")[0] ?? "#/";
  const withQuery = (href: string) => current === href;
  const baseActive = (href: string) => path === href || path.startsWith(`${href}/`);
  switch (page) {
    case "home":
      return {
        title: "Assistant",
        subtitle: "Ask, scan and triage from one console.",
        items: [
          { label: "Operator Overview", href: "#/", active: current === "#/" || current === "" },
          ...(route.id ? [{ label: "Current chat", href: current, active: true }] : []),
          { label: "Active scans", href: "#/scans", badge: counts.activeScans, tone: "red" as const },
          { label: "Open findings", href: "#/findings?state=open", badge: counts.openFindings, tone: counts.critical ? "red" as const : counts.high ? "amber" as const : "neutral" as const },
          { label: "Pentests", href: "#/pentests" },
        ],
      };
    case "dashboard":
      return {
        title: "Dashboard",
        subtitle: "Security posture at a glance.",
        items: [
          { label: "Security overview", href: "#/dashboard", active: path === "#/dashboard" },
          { label: "Open findings", href: "#/findings?state=open", badge: counts.openFindings, tone: counts.critical ? "red" : "amber" as const },
          { label: "Running scans", href: "#/scans", badge: counts.activeScans, tone: "red" as const },
          { label: "Projects", href: "#/projects" },
        ],
      };
    case "scans":
      return {
        title: "Scans",
        subtitle: "Source scans across your projects.",
        items: [
          { label: "All scans", href: "#/scans", active: path === "#/scans", badge: counts.activeScans || undefined, tone: "red" as const },
          { label: "New scan", href: "#/scans/new", active: route.id === "new" },
          ...(route.id && route.id !== "new" ? [{ label: "Current scan", href: current, active: true }] : []),
          { label: "Findings", href: "#/findings", badge: counts.openFindings },
        ],
      };
    case "findings": {
      const openQuery = current === "#/findings?state=open";
      const severityQuery = (key: string) => withQuery(`#/findings?severity=${key}&state=open`);
      const plain = path === "#/findings" && !current.includes("severity=") && !openQuery;
      return {
        title: "Findings",
        subtitle: "Open issues from scans and pentests.",
        items: [
          { label: "All findings", href: "#/findings", active: plain },
          { label: "Open", href: "#/findings?state=open", active: openQuery, badge: counts.openFindings },
          { label: "Critical", href: "#/findings?severity=critical&state=open", active: severityQuery("critical"), badge: counts.critical, tone: "red" },
          { label: "High", href: "#/findings?severity=high&state=open", active: severityQuery("high"), badge: counts.high, tone: "amber" },
          { label: "Medium", href: "#/findings?severity=medium&state=open", active: severityQuery("medium"), badge: counts.medium, tone: "amber" },
          { label: "Low", href: "#/findings?severity=low&state=open", active: severityQuery("low"), badge: counts.low, tone: "neutral" },
        ],
      };
    }
    case "pentests":
      return {
        title: "Pentests",
        subtitle: "Authorized pentests in the Docker sandbox.",
        items: [
          { label: "Engagements", href: "#/pentests", active: path === "#/pentests" },
          { label: "New pentest", href: "#/pentests/new", active: path === "#/pentests/new" },
          ...(route.id && route.id !== "new" ? [{ label: "Current engagement", href: `#/pentests/${route.id}`, active: baseActive(`#/pentests/${route.id}`) }] : []),
        ],
      };
    case "projects":
      return {
        title: "Projects",
        subtitle: "Folders RedHarness has scanned.",
        items: [
          { label: "All projects", href: "#/projects", active: path === "#/projects" },
          { label: "Scans", href: "#/scans", badge: counts.activeScans, tone: "red" as const },
          { label: "Open findings", href: "#/findings?state=open", badge: counts.openFindings, tone: "amber" as const },
        ],
      };
    case "settings":
      return {
        title: "Settings",
        subtitle: "Providers, limits and workspace.",
        items: SETTINGS_TABS.map(([key, label]) => {
          const href = key === "provider" ? "#/settings" : `#/settings/${key}`;
          return { label, href, active: path === href };
        }),
      };
  }
}

const DARK_QUERY = "(prefers-color-scheme: dark)";
/** Red Harness is dark by default. Its own key keeps an earlier saved light choice from hiding that. */
const THEME_KEY = "redharness-theme-v3";
/** The saved theme choice; "system" follows the OS (company/app account menu). */
function readTheme(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "system" || saved === "dark" ? saved : "dark";
  } catch {
    return "dark";
  }
}
function useResolvedTheme(choice: ThemeChoice) {
  const [systemDark, setSystemDark] = useState(
    () => window.matchMedia(DARK_QUERY).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    const change = () => setSystemDark(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);
  return choice === "system" ? (systemDark ? "dark" : "light") : choice;
}

export function App() {
  const refreshGate = useRequestGate();
  const [route, setRoute] = useState(readRoute);
  const [scans, setScans] = useState<Report[]>([]);
  const [findings, setFindings] = useState<FindingRecord[]>([]);
  const [pentestFindings, setPentestFindings] = useState<PentestFindingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contextCollapsed, setContextCollapsed] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  const [activityOpen, setActivityOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [hash, setHash] = useState(() => window.location.hash);
  const [settingsView, setSettingsView] = useState<SettingsResponse["settings"]>();
  const openFind = useCallback(() => setFindOpen(true), []);
  // The council can still reject a running scan's candidates; show settled results only.
  const runningIds = useMemo(
    () => new Set(scans.filter((scan) => scan.state === "running").map((scan) => scan.id)),
    [scans],
  );
  // Folders scanned before: offered as a new pentest's source code.
  const pentestProjects = useMemo(() => projectOptions(scans), [scans]);
  const settledFindings = useMemo(
    () => findings.filter((finding) => !runningIds.has(finding.scanId)),
    [findings, runningIds],
  );
  // Stable identity for the combined list so the findings tree is not rebuilt each render.
  const allFindings = useMemo(
    () => [...settledFindings, ...pentestFindings],
    [settledFindings, pentestFindings],
  );
  // First-run setup shows once per workspace: until it is finished or skipped,
  // and only while there is no scan yet. `?onboarding` replays it on demand.
  const [setupDone, setSetupDone] = useState<boolean>();
  // The saved custom endpoints, shared via context so every provider logo and name can resolve a
  // hosted preset (OpenRouter, OrcaRouter, …) to its brand, the way the Settings provider list does.
  const [endpoints, setEndpoints] = useState<readonly EndpointInfo[]>([]);
  const [setupPreview, setSetupPreview] = useState(() => new URLSearchParams(window.location.search).has("onboarding"));
  useEffect(() => {
    const controller = new AbortController();
    void request<SettingsResponse>("/settings", { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        setSetupDone(!!result.settings.onboarding?.done);
        setEndpoints(result.settings.customEndpoints ?? []);
        setSettingsView(result.settings);
      })
      // Settings that can't be read must not lock the app behind setup.
      .catch(() => { if (!controller.signal.aborted) setSetupDone(true); });
    return () => controller.abort();
  }, []);
  // A workspace that already has scans is past setup: record it, so emptying it later doesn't bring setup back.
  useEffect(() => {
    if (setupDone !== false || loading || !scans.length) return;
    setSetupDone(true);
    void request<SettingsResponse>("/settings", { method: "PATCH", body: JSON.stringify({ onboarding: { done: true } }) }).catch(() => {});
  }, [setupDone, loading, scans.length]);
  const leaveSetup = useCallback((then: () => void) => {
    const url = new URL(window.location.href);
    url.searchParams.delete("onboarding");
    window.history.replaceState(window.history.state, "", url);
    setSetupPreview(false);
    setSetupDone(true);
    then();
  }, []);
  const [theme, setTheme] = useState(readTheme);
  const resolvedTheme = useResolvedTheme(theme);
  // Signatures of the last applied data, so an unchanged poll does not replace
  // state (which would re-parse ~10MB and re-render the whole tree every tick).
  const sigs = useRef({ scans: "", findings: "", pentest: "" });
  const refresh = useCallback(async () => {
    const signal = refreshGate.begin(true)!;
    try {
      const [scanResult, findingResult, pentestResult] = await Promise.all([
        request<ScansResponse>("/scans", { signal }),
        request<FindingsResponse>("/findings", { signal }),
        // An install without the pentest engine still shows code findings.
        request<PentestFindingsResponse>("/pentests/findings", { signal }).catch(() => ({ findings: [] })),
      ]);
      if (!refreshGate.owns(signal)) return;
      // The whole record: progress, phases, usage and notes change without the state changing.
      const scanSig = JSON.stringify(scanResult.scans);
      const findingSig = JSON.stringify(findingResult.findings);
      const pentestSig = JSON.stringify(pentestResult.findings);
      if (scanSig !== sigs.current.scans) { sigs.current.scans = scanSig; setScans(scanResult.scans); }
      if (findingSig !== sigs.current.findings) { sigs.current.findings = findingSig; setFindings(findingResult.findings); }
      if (pentestSig !== sigs.current.pentest) { sigs.current.pentest = pentestSig; setPentestFindings(pentestResult.findings); }
      setError(null);
    } catch (failure) {
      if (refreshGate.owns(signal)) setError(errorMessage(failure));
    } finally {
      if (refreshGate.owns(signal)) setLoading(false);
      refreshGate.finish(signal);
    }
  }, [refreshGate]);
  // Poll fast while a scan or pentest is running (to catch it finishing), slow
  // when everything is idle, and pause entirely when the tab is hidden.
  const anyRunning = scans.some((scan) => scan.state === "running");
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => (anyRunning ? 4000 : document.hidden ? 60000 : 20000);
    const poll = async () => {
      if (!document.hidden) await refresh();
      if (active) timer = setTimeout(poll, next());
    };
    void poll();
    const onVisible = () => { if (!document.hidden && active) { clearTimeout(timer); void poll(); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, anyRunning]);
  useEffect(() => {
    const change = () => { setRoute(readRoute()); setHash(window.location.hash); };
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  // Keep the topbar's model / provider health fresh after visiting Settings.
  useEffect(() => {
    const controller = new AbortController();
    void request<SettingsResponse>("/settings", { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setSettingsView(result.settings); })
      .catch(() => {});
    return () => controller.abort();
  }, [route.page]);
  useEffect(() => {
    // ⌘B / Ctrl+B toggles the sidebar, as in company/app.
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key.toLowerCase() === "b" &&
        (event.metaKey || event.ctrlKey) &&
        !event.altKey &&
        !event.shiftKey
      ) {
        event.preventDefault();
        setContextCollapsed((value) => !value);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
  }, [resolvedTheme]);
  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }, [theme]);

  // ---- Console chrome data: counts, scope, model health, alerts, context sidebar and activity feed ----
  const counts: ConsoleCounts = useMemo(() => {
    const open = allFindings.filter(isOpenFinding);
    const bySeverity = (severity: string) => open.filter((finding) => finding.severity === severity).length;
    const critical = bySeverity("critical");
    const high = bySeverity("high");
    return {
      activeScans: scans.filter((scan) => scan.state === "running").length,
      totalScans: scans.length,
      openFindings: open.length,
      critical,
      high,
      medium: bySeverity("medium"),
      low: bySeverity("low"),
      openCriticalHigh: critical + high,
    };
  }, [allFindings, scans]);
  const scopeTarget: ScopeTarget = useMemo(() => {
    const latest = [...scans].sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))[0];
    if (!latest) return { label: "No target", scope: "Unrestricted", href: "#/projects", detail: "Run a scan to lock a scope" };
    return {
      label: latest.project,
      scope: "In-Scope Locked",
      href: `#/scans/${latest.id}`,
      detail: `${scans.length} scan${scans.length === 1 ? "" : "s"} recorded`,
    };
  }, [scans]);
  const topbarModel: TopbarModel = useMemo(() => {
    const ref = settingsView?.provider;
    const status = ref ? settingsView?.providers.find((item) => item.id === ref) : undefined;
    return {
      label: ref ? providerLabel(ref, settingsView?.customEndpoints ?? []) : "Provider",
      model: settingsView?.model,
      ready: !!status?.ready,
    };
  }, [settingsView]);
  const alerts: TopbarAlert[] = useMemo(() => {
    const list: TopbarAlert[] = [];
    if (counts.activeScans > 0) list.push({ id: "active", text: `${counts.activeScans} scan${counts.activeScans === 1 ? "" : "s"} running now`, href: "#/scans", tone: "red" });
    if (counts.critical > 0) list.push({ id: "critical", text: `${counts.critical} critical finding${counts.critical === 1 ? "" : "s"} open`, href: "#/findings?severity=critical&state=open", tone: "red" });
    if (counts.high > 0) list.push({ id: "high", text: `${counts.high} high finding${counts.high === 1 ? "" : "s"} open`, href: "#/findings?severity=high&state=open", tone: "amber" });
    if (settingsView && settingsView.model && !topbarModel.ready) list.push({ id: "model", text: "Default provider is not connected", href: "#/settings", tone: "amber" });
    if (!counts.totalScans && !loading) list.push({ id: "empty", text: "No scans yet — launch a quick recon", href: "#/scans/new", tone: "neutral" });
    return list;
  }, [counts, settingsView, topbarModel, loading]);
  const crumbs = useMemo(() => {
    const parts = ["Workspace", PAGE_LABELS[route.page]];
    if (route.page === "home" && route.id) parts.push("Chat");
    if (route.page === "scans" && route.id) parts.push(route.id === "new" ? "New scan" : "Scan detail");
    if (route.page === "pentests" && route.id) parts.push(route.id === "new" ? "New pentest" : route.more.length ? "Run detail" : "Engagement");
    if (route.page === "settings" && route.id) parts.push(SETTINGS_TABS.find(([key]) => key === route.id)?.[1] ?? "Settings");
    return parts;
  }, [route]);
  const context = contextFor(route.page, route, counts, hash);
  const activityFeed = useMemo(() => buildActivityFeed(scans), [scans]);

  // An unknown hash route gets the full-page 404, matching the app.
  if (route.notFound) return <NotFoundPage />;
  const showSetup = setupPreview || (setupDone === false && !loading && !scans.length);
  // Hold the shell back until we know whether setup owns the window.
  if (!setupPreview && (setupDone === undefined || (setupDone === false && loading))) return <div className="app-shell" />;
  if (showSetup) {
    return (
      <div className="app-shell">
        <div className="main-frame">
          <main id="main-content" className="main" tabIndex={-1}>
            <Onboarding
              preview={setupPreview}
              onEndpointsChange={setEndpoints}
              onSkip={() => leaveSetup(() => navigate("home"))}
              onStarted={(scan) => leaveSetup(() => { navigate("scans", scan.id); void refresh(); })}
            />
          </main>
        </div>
      </div>
    );
  }
  return (
    <EndpointsProvider value={endpoints}>
    <div className={`app-shell console-shell${contextCollapsed ? " context-collapsed" : ""}${activityOpen ? " activity-open" : ""}`}>
      <GlobalShortcuts onFind={openFind} />
      <FindPalette open={findOpen} onOpenChange={setFindOpen} scans={scans} findings={settledFindings} theme={theme} onTheme={setTheme} />
      <a
        href="#main-content"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip to content
      </a>
      <ConsoleRail
        page={route.page}
        counts={counts}
        contextCollapsed={contextCollapsed}
        onToggleContext={() => setContextCollapsed((value) => !value)}
        onFind={openFind}
      />
      <ContextSidebar
        title={context.title}
        subtitle={context.subtitle}
        items={context.items}
        counts={counts}
        onFind={openFind}
        theme={theme}
        onThemeChange={setTheme}
      />
      <div className="main-frame">
        <main id="main-content" className="main" tabIndex={-1}>
          <Topbar
            crumbs={crumbs}
            target={scopeTarget}
            model={topbarModel}
            alerts={alerts}
            activityOpen={activityOpen}
            onToggleActivity={() => setActivityOpen((value) => !value)}
          />
          <ErrorBanner message={error} />
          <ErrorBoundary resetKey={`${route.page}/${route.id ?? ""}/${route.sub ?? ""}`} where="this page">
            {route.page === "home" && (
              <HomePage scans={scans} findings={allFindings} chatId={route.id} loading={loading} refresh={refresh} />
            )}
            {route.page === "dashboard" && (
              <DashboardPage
                scans={scans}
                findings={settledFindings}
                loading={loading}
                refresh={refresh}
              />
            )}
            {route.page === "scans" && route.id === "new" && (
              <NewScanPage
                scans={scans}
                onCancel={() => navigate("scans")}
                // The list is refreshed first, so the new scan's page has it to show.
                onStarted={(scan) => {
                  // Show the scan from what the server just returned: a refresh can be superseded or fail.
                  setScans(current => current.some(item => item.id === scan.id) ? current : [scan, ...current]);
                  replaceRoute(routeHash("scans", scan.id));
                  void refresh();
                }}
              />
            )}
            {route.page === "scans" && route.id !== "new" && (
              <ScansPage
                scans={scans}
                loading={loading}
                selectedId={route.id}
                findingId={route.sub}
                refresh={refresh}
              />
            )}
            {route.page === "findings" && (
              <FindingsPage
                findings={allFindings}
                loading={loading}
                selectedId={route.id}
                refresh={refresh}
              />
            )}
            {route.page === "pentests" && (
              <PentestsPage id={route.id} sub={route.sub} extra={route.extra} more={route.more} refreshFindings={refresh} projects={pentestProjects} />
            )}
            {route.page === "projects" && (
              <ProjectsPage scans={scans} findings={settledFindings} loading={loading} refresh={refresh} />
            )}
            {route.page === "settings" && <SettingsPage tab={route.id} onEndpointsChange={setEndpoints} />}
          </ErrorBoundary>
        </main>
        <ActivityDrawer
          open={activityOpen}
          onClose={() => setActivityOpen(false)}
          entries={activityFeed}
          running={counts.activeScans > 0}
        />
      </div>
    </div>
    </EndpointsProvider>
  );
}
