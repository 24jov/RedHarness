import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import type { Report } from "../../../src/shared/contracts";
import type { Page } from "../App";
import {
  ChevronRight,
  CircleAlert,
  Globe,
  IconNavOverview,
  IconNavPentests,
  IconNavProjects,
  IconNavScans,
  IconNavSettings,
  IconNavShield,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Search,
  X,
} from "./nucleo-icons";
import { GoldGroundMark, RedHarnessLogo } from "./ui";
import { SidebarLinks, type ThemeChoice } from "./SidebarMenu";
import { MOD, isMac } from "./Shortcuts";

/** Live counts shown in the rail, context sidebar and top utility bar. */
export interface ConsoleCounts {
  activeScans: number;
  totalScans: number;
  openFindings: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  openCriticalHigh: number;
}

/** One sub-view in the secondary context sidebar. */
export interface ContextItem {
  label: string;
  href: string;
  active?: boolean;
  badge?: number;
  tone?: "red" | "amber" | "emerald" | "neutral";
}

/** One line of the activity / log drawer, derived from real scan events. */
export interface ActivityEntry {
  at: string;
  source: string;
  text: string;
  tone?: "ok" | "warn" | "error";
}

export interface ScopeTarget {
  label: string;
  href: string;
  scope: "In-Scope Locked" | "Unrestricted";
  detail?: string;
}

export interface TopbarModel {
  label: string;
  model?: string;
  ready: boolean;
}

export interface TopbarAlert {
  id: string;
  text: string;
  href?: string;
  tone?: "red" | "amber" | "emerald" | "neutral";
}

const RAIL_ITEMS = [
  { page: "home" as const, label: "Assistant", href: "#/", Icon: GoldGroundMark },
  { page: "dashboard" as const, label: "Dashboard", href: "#/dashboard", Icon: IconNavOverview },
  { page: "scans" as const, label: "Scans", href: "#/scans", Icon: IconNavScans },
  { page: "findings" as const, label: "Findings", href: "#/findings", Icon: IconNavShield },
  { page: "pentests" as const, label: "Pentests", href: "#/pentests", Icon: IconNavPentests },
  { page: "projects" as const, label: "Projects", href: "#/projects", Icon: IconNavProjects },
  { page: "settings" as const, label: "Settings", href: "#/settings", Icon: IconNavSettings },
];

/** Narrow icon-only primary rail (56px). Crisp tooltips, a left active indicator and a live dot for running scans. */
export function ConsoleRail({
  page,
  counts,
  contextCollapsed,
  onToggleContext,
  onFind,
}: {
  page: Page;
  counts: ConsoleCounts;
  contextCollapsed: boolean;
  onToggleContext: () => void;
  onFind: () => void;
}) {
  return (
    <nav className="rail" aria-label="Primary navigation">
      <a className="rail-brand" href="#/" aria-label="RedHarness home" data-tooltip="RedHarness home">
        <RedHarnessLogo size={18} />
      </a>
      <div className="rail-items">
        {RAIL_ITEMS.map(({ page: target, label, href, Icon }) => (
          <a
            key={target}
            href={href}
            className="rail-item"
            aria-label={label}
            aria-current={page === target ? "page" : undefined}
            data-tooltip={label}
          >
            <Icon size={18} />
            {target === "scans" && counts.activeScans > 0 && <span className="rail-live" aria-hidden="true" />}
          </a>
        ))}
      </div>
      <div className="rail-bottom">
        <button type="button" className="rail-item" onClick={onFind} aria-label="Quick find" data-tooltip={`Quick find (${MOD} K)`}>
          <Search size={18} />
        </button>
        <button
          type="button"
          className="rail-item"
          onClick={onToggleContext}
          aria-label={contextCollapsed ? "Show context panel" : "Hide context panel"}
          aria-expanded={!contextCollapsed}
          data-tooltip={`${contextCollapsed ? "Show" : "Hide"} context panel (${MOD} B)`}
        >
          {contextCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
        </button>
      </div>
    </nav>
  );
}

/** Collapsible secondary context sidebar (232px): quick find, workspace sub-views, live badges and theme/links. */
export function ContextSidebar({
  title,
  subtitle,
  items,
  counts,
  onFind,
  theme,
  onThemeChange,
}: {
  title: string;
  subtitle?: string;
  items: ContextItem[];
  counts: ConsoleCounts;
  onFind: () => void;
  theme: ThemeChoice;
  onThemeChange: (theme: ThemeChoice) => void;
}) {
  return (
    <aside className="context" aria-label={`${title} views`}>
      <div className="context-head">
        <button
          type="button"
          className="find-button"
          onClick={onFind}
          aria-label="Find"
          aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
        >
          <Search size={15} />
          <span>Quick find</span>
          <kbd>{MOD} K</kbd>
        </button>
      </div>
      <div className="context-scroll">
        <div className="context-kicker">Workspace</div>
        <div className="context-title">{title}</div>
        {subtitle && <p className="context-subtitle">{subtitle}</p>}
        <nav className="context-nav" aria-label="Views">
          {items.map((item) => (
            <a
              key={`${item.label}-${item.href}`}
              href={item.href}
              className="context-item"
              aria-current={item.active ? "page" : undefined}
            >
              <span className="context-item-label">{item.label}</span>
              {item.badge !== undefined && item.badge > 0 && (
                <span className="context-badge mono" data-tone={item.tone ?? "neutral"}>
                  {item.badge > 999 ? "999+" : item.badge}
                </span>
              )}
            </a>
          ))}
        </nav>
        <div className="context-live">
          <div className="context-kicker">Live signals</div>
          <div className="context-signal">
            <span className="signal-dot" data-tone={counts.activeScans ? "red" : "neutral"} aria-hidden="true" />
            <span>Active scans</span>
            <span className="context-signal-value mono">{counts.activeScans}</span>
          </div>
          <div className="context-signal">
            <span className="signal-dot" data-tone={counts.critical ? "red" : counts.high ? "amber" : "emerald"} aria-hidden="true" />
            <span>Open critical / high</span>
            <span className="context-signal-value mono">{counts.critical} / {counts.high}</span>
          </div>
          <div className="context-signal">
            <span className="signal-dot" data-tone={counts.openFindings ? "amber" : "emerald"} aria-hidden="true" />
            <span>Open findings</span>
            <span className="context-signal-value mono">{counts.openFindings}</span>
          </div>
        </div>
      </div>
      <div className="context-footer">
        <SidebarLinks rail={false} theme={theme} onThemeChange={onThemeChange} />
      </div>
    </aside>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 16 16" width={15} height={15} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6.8a4 4 0 0 1 8 0c0 3 1.2 4 1.2 4H2.8s1.2-1 1.2-4Z" />
      <path d="M6.6 13a1.6 1.6 0 0 0 2.8 0" />
    </svg>
  );
}

function TerminalIcon({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="1.6" />
      <path d="m4.8 6.4 2 1.8-2 1.8M8.6 10.2h2.8" />
    </svg>
  );
}

/** Top breadcrumb and utility bar: Workspace / View, scope chip, model health, notifications, activity and settings. */
export function Topbar({
  crumbs,
  target,
  model,
  alerts,
  activityOpen,
  onToggleActivity,
}: {
  crumbs: string[];
  target: ScopeTarget;
  model: TopbarModel;
  alerts: TopbarAlert[];
  activityOpen: boolean;
  onToggleActivity: () => void;
}) {
  const [notifyOpen, setNotifyOpen] = useState(false);
  const notifyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!notifyOpen) return;
    const onDown = (event: PointerEvent) => {
      if (notifyRef.current && !notifyRef.current.contains(event.target as Node)) setNotifyOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setNotifyOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [notifyOpen]);

  return (
    <header className="topbar">
      <nav className="topbar-crumbs" aria-label="Breadcrumb">
        {crumbs.map((crumb, index) => (
          <Fragment key={`${crumb}-${index}`}>
            {index > 0 && <ChevronRight size={11} className="crumb-sep" aria-hidden="true" />}
            <span className={index === crumbs.length - 1 ? "crumb-current" : "crumb"} aria-current={index === crumbs.length - 1 ? "page" : undefined}>
              {crumb}
            </span>
          </Fragment>
        ))}
      </nav>
      <div className="topbar-utils">
        <a className="top-chip top-chip-scope" href={target.href} title={`${target.label} — ${target.scope}${target.detail ? ` · ${target.detail}` : ""}`}>
          {target.scope === "In-Scope Locked" ? <Lock size={12} /> : <Globe size={12} />}
          <span className="top-chip-label truncate">{target.label}</span>
          <span className="top-chip-meta">{target.scope}</span>
        </a>
        <a className={`top-chip top-chip-model${model.ready ? "" : " is-offline"}`} href="#/settings" title={model.model ? `Model endpoint: ${model.label} · ${model.model}` : "No model endpoint configured — open Settings"}>
          <Plug size={12} />
          <span className="top-chip-model-name mono truncate">{model.model ?? "No model"}</span>
          <span className="top-chip-health" data-ok={model.ready ? "true" : "false"} aria-hidden="true" />
        </a>
        <div className="topbar-notify" ref={notifyRef}>
          <button
            type="button"
            className="top-icon-btn"
            aria-label={`Notifications${alerts.length ? ` (${alerts.length})` : ""}`}
            aria-expanded={notifyOpen}
            aria-haspopup="dialog"
            title="Notifications"
            onClick={() => setNotifyOpen((value) => !value)}
          >
            <BellIcon />
            {alerts.length > 0 && <span className="top-icon-badge mono" aria-hidden="true">{alerts.length > 9 ? "9+" : alerts.length}</span>}
          </button>
          {notifyOpen && (
            <div className="topbar-popover" role="dialog" aria-label="Notifications">
              <div className="topbar-popover-head">
                <span>Notifications</span>
                <span className="mono">{alerts.length}</span>
              </div>
              {alerts.length === 0 ? (
                <p className="notify-empty">All quiet. No active scans or open critical findings.</p>
              ) : (
                alerts.map((alert) => {
                  const content = (
                    <>
                      <span className="signal-dot" data-tone={alert.tone ?? "neutral"} aria-hidden="true" />
                      <span>{alert.text}</span>
                    </>
                  );
                  return alert.href ? (
                    <a key={alert.id} className="notify-row" href={alert.href} onClick={() => setNotifyOpen(false)}>{content}</a>
                  ) : (
                    <div key={alert.id} className="notify-row">{content}</div>
                  );
                })
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          className={`top-chip top-chip-activity${activityOpen ? " is-active" : ""}`}
          aria-pressed={activityOpen}
          aria-label="Toggle activity log drawer"
          title="Activity log drawer"
          onClick={onToggleActivity}
        >
          <TerminalIcon />
          <span className="top-chip-label">Activity</span>
        </button>
        <a className="top-icon-btn" href="#/settings" aria-label="Settings" title="Settings">
          <IconNavSettings size={15} />
        </a>
      </div>
    </header>
  );
}

function clockTime(at: string): string {
  const date = new Date(at);
  if (Number.isNaN(date.getTime())) return "--:--:--";
  return date.toLocaleTimeString("en-GB", { hour12: false });
}

/** Turn the recent scan events into newest-first activity lines (tone picked from the message). */
export function buildActivityFeed(scans: Report[], limit = 90): ActivityEntry[] {
  const entries: ActivityEntry[] = [];
  for (const scan of scans) {
    const source = scan.project || "scan";
    for (const event of scan.events.slice(-45)) {
      const message = event.message.trim();
      if (!message) continue;
      const lower = message.toLowerCase();
      const tone: ActivityEntry["tone"] = /fail|error|cancel/.test(lower) ? "error"
        : /warn|partial|pause|limit|budget|spend|retry/.test(lower) ? "warn"
        : /complete|finish|validated|done|concluded/.test(lower) ? "ok" : undefined;
      entries.push({ at: event.at, source, text: message, tone });
    }
  }
  return entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit);
}

/** Collapsible right-side activity / log drawer: live tool output and events without leaving the page. */
export function ActivityDrawer({
  open,
  onClose,
  entries,
  running,
}: {
  open: boolean;
  onClose: () => void;
  entries: ActivityEntry[];
  running: boolean;
}) {
  if (!open) return null;
  return (
    <aside className="activity-drawer" aria-label="Activity log">
      <header className="activity-head">
        <div>
          <h2>Activity</h2>
          <span className="activity-sub">Live events &amp; tool output</span>
        </div>
        <div className="activity-head-actions">
          <span className={`activity-status${running ? " is-live" : ""}`}>
            <span className="signal-dot" data-tone={running ? "red" : "neutral"} aria-hidden="true" />
            {running ? "Live" : "Idle"}
          </span>
          <button type="button" className="icon-button" aria-label="Close activity drawer" title="Close" onClick={onClose}>
            <X size={14} />
          </button>
        </div>
      </header>
      <div className="activity-body" aria-live="polite">
        {entries.length === 0 ? (
          <div className="activity-empty">
            <CircleAlert size={18} />
            <p>No activity yet</p>
            <span>Start a scan or ask the Assistant — live events, tool output and proxy activity show up here.</span>
            <a className="button primary" href="#/scans/new" onClick={onClose}>Run a scan</a>
          </div>
        ) : (
          entries.map((entry, index) => (
            <div key={`${entry.at}-${index}`} className="activity-row" data-tone={entry.tone}>
              <span className="activity-time mono">{clockTime(entry.at)}</span>
              <span className="activity-dot" data-tone={entry.tone ?? "neutral"} aria-hidden="true" />
              <div className="activity-text">
                <span className="activity-source">{entry.source}</span>
                <span>{entry.text}</span>
              </div>
            </div>
          ))
        )}
      </div>
      <footer className="activity-foot">
        <span className="mono">{entries.length}</span> events · newest first
      </footer>
    </aside>
  );
}

/** A tiny helper so callers can render a labelled icon button consistently (used by tests/docs). */
export function ConsoleIconButton({ label, onClick, children }: { label: string; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" className="top-icon-btn" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}
