import { useId, useMemo, useState } from "react";
import type { Report } from "../../../src/shared/contracts";
import type { InboxFinding } from "../components/FindingsInbox";
import { Select } from "../components/controls/Select";
import { ArrowUpRight, CircleAlert, Clock, Globe, Lock, ShieldCheck, Target } from "../components/nucleo-icons";
import "./overview.css";

const SEVERITIES = ["critical", "high", "medium", "low"] as const;
type Severity = (typeof SEVERITIES)[number];
type Tone = "red" | "orange" | "amber" | "emerald" | "neutral";

const SEVERITY_META: Record<Severity, { label: string; color: string; tone: Tone }> = {
  critical: { label: "Critical", color: "#E53935", tone: "red" },
  high: { label: "High", color: "#FB923C", tone: "orange" },
  medium: { label: "Medium", color: "#F59E0B", tone: "amber" },
  low: { label: "Low", color: "#A1A1AA", tone: "neutral" },
};

const CATEGORY_RULES: { label: string; pattern: RegExp }[] = [
  { label: "Access control", pattern: /idor|access|authoriz|privilege|tenant|ownership|bola|bfla|traversal|path|csrf|forced/i },
  { label: "Auth & session", pattern: /auth|session|jwt|token|password|login|oauth|sso|mfa|cookie|credential/i },
  { label: "Injection", pattern: /inject|xss|sql|command|ssti|template|xxe|ldap|nosql|crlf|deserial/i },
  { label: "Misconfig", pattern: /misconfig|config|header|cors|tls|cert|expos|debug|default|secret|hardcod|disclos/i },
];

const projectOf = (finding: InboxFinding): string => ("project" in finding ? finding.project : finding.engagementName);
const isOpen = (finding: InboxFinding): boolean => finding.status !== "resolved" && finding.status !== "dismissed";
const categoryOf = (finding: InboxFinding): string => {
  const text = [
    finding.title,
    finding.cwe,
    "vulnerability_class" in finding ? finding.vulnerability_class : "",
    "summary" in finding ? finding.summary : "",
  ].join(" ");
  return CATEGORY_RULES.find((rule) => rule.pattern.test(text))?.label ?? "Other";
};

function elapsedLabel(startedAt: string, finishedAt?: string): string {
  const start = Date.parse(startedAt);
  const end = finishedAt ? Date.parse(finishedAt) : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end)) return "—";
  const seconds = Math.max(0, Math.round((end - start) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function scanProgress(scan?: Report): number {
  if (!scan) return 0;
  const tasks = scan.execution?.tasks ?? [];
  if (tasks.length) {
    const done = tasks.filter((task) => ["complete", "failed", "limited", "blocked"].includes(task.state)).length;
    return Math.round((done / tasks.length) * 100);
  }
  if (scan.state === "running") return scan.paused ? 60 : 8;
  if (scan.state === "complete") return 100;
  if (scan.state === "partial") return 72;
  return 0;
}

function scanStatus(scan: Report): { label: string; tone: Tone } {
  if (scan.paused) return { label: "Paused", tone: "amber" };
  if (scan.providerWait) return { label: "Waiting", tone: "amber" };
  if (scan.state === "running") return { label: "Running", tone: "red" };
  if (scan.state === "complete") return { label: "Complete", tone: "emerald" };
  if (scan.state === "partial") return { label: "Partial", tone: "amber" };
  if (scan.state === "failed") return { label: "Failed", tone: "red" };
  return { label: "Cancelled", tone: "neutral" };
}

function localClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

/**
 * RedHarness Operator Overview: target/scope, gauges, findings distribution, live activity chart and recent runs,
 * built only from the scans and findings the workspace already loads. Empty states stay structural with one CTA.
 */
export function HomeOverview({
  scans,
  findings,
  projects,
  project,
  onProjectChange,
  loading,
}: {
  scans: Report[];
  findings: InboxFinding[];
  projects: { value: string; label: string }[];
  project: string;
  onProjectChange: (value: string) => void;
  loading: boolean;
}) {
  const orderedScans = useMemo(
    () => [...scans].sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0)),
    [scans],
  );
  const openFindings = useMemo(() => findings.filter(isOpen), [findings]);
  const severity = useMemo(() => {
    const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 };
    for (const finding of openFindings) if (finding.severity in counts) counts[finding.severity as Severity] += 1;
    return counts;
  }, [openFindings]);
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const finding of openFindings) counts.set(categoryOf(finding), (counts.get(categoryOf(finding)) ?? 0) + 1);
    const rows = [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    return rows.length ? rows.slice(0, 4) : [];
  }, [openFindings]);

  const activeScan = orderedScans.find((scan) => scan.state === "running");
  const latestScan = orderedScans[0];
  const focusScan = activeScan ?? latestScan;
  const progress = scanProgress(focusScan);
  const riskScore = Math.min(100, severity.critical * 24 + severity.high * 12 + severity.medium * 5 + severity.low * 2);
  const riskLabel = riskScore === 0
    ? (openFindings.length ? "Minimal" : "No open risk")
    : riskScore < 25 ? "Low" : riskScore < 50 ? "Moderate" : riskScore < 75 ? "Elevated" : "Critical";

  // ---- Target / scope ----
  const selected = projects.find((option) => option.value === project);
  const targetScans = selected ? orderedScans.filter((scan) => scan.root === selected.value) : orderedScans;
  const targetFindings = selected
    ? openFindings.filter((finding) => ("root" in finding && finding.root === selected.value) || ("targetUrl" in finding && finding.targetUrl === selected.value))
    : openFindings;
  const filesMapped = targetScans.reduce((max, scan) => Math.max(max, scan.inventory?.files ?? 0), 0);
  const scopeLabel = selected ? "In-Scope Locked" : "Unrestricted";

  // ---- Activity series: last 60 minutes in 5-minute buckets, from real scan events ----
  const series = useMemo(() => {
    const bucketMs = 5 * 60_000;
    const count = 12;
    const now = Date.now();
    const start = now - bucketMs * count;
    const events = Array.from({ length: count }, () => 0);
    const findingEvents = Array.from({ length: count }, () => 0);
    for (const scan of scans) {
      for (const event of scan.events ?? []) {
        const time = Date.parse(event.at);
        if (!Number.isFinite(time) || time < start || time > now + 60_000) continue;
        const index = Math.min(count - 1, Math.max(0, Math.floor((time - start) / bucketMs)));
        events[index] = (events[index] ?? 0) + 1;
        if (/finding/i.test(event.message)) findingEvents[index] = (findingEvents[index] ?? 0) + 1;
      }
    }
    return { bucketMs, count, start, events, findingEvents, total: events.reduce((sum, value) => sum + value, 0) };
  }, [scans]);

  const runs = orderedScans.slice(0, 6);
  const queueTasks = activeScan?.execution?.tasks ?? [];
  const runningTasks = queueTasks.filter((task) => task.state === "running");
  const queuedTasks = queueTasks.filter((task) => task.state === "queued");
  const doneTasks = queueTasks.filter((task) => ["complete", "failed", "limited", "blocked"].includes(task.state));

  return (
    <div className="ov-grid">
      {/* Active target / scope */}
      <section className="ov-card ov-target" aria-label="Active target and scope">
        <div className="ov-card-head">
          <span className="ov-card-title"><Target size={13} /> Active target</span>
          <span className="ov-scope-pill" data-locked={selected ? "true" : "false"}>
            {selected ? <Lock size={11} /> : <Globe size={11} />}
            {scopeLabel}
          </span>
        </div>
        {projects.length > 0 ? (
          <div className="ov-target-body">
            <div className="ov-target-name truncate" title={selected?.value}>{selected?.label ?? "All projects"}</div>
            <div className="ov-target-path mono truncate" title={selected?.value}>{selected ? selected.value : "No scope lock — every scanned project"}</div>
            <Select
              className="ov-target-select"
              aria-label="Active target"
              value={selected ? selected.value : "all"}
              onValueChange={onProjectChange}
              options={[{ value: "all", label: "All projects" }, ...projects]}
            />
          </div>
        ) : (
          <div className="ov-target-name">No target selected</div>
        )}
        {selected || scans.length > 0 ? (
          <dl className="ov-stats">
            <div><dt>Files mapped</dt><dd className="mono">{filesMapped || "—"}</dd></div>
            <div><dt>Scans</dt><dd className="mono">{targetScans.length}</dd></div>
            <div><dt>Open findings</dt><dd className="mono">{targetFindings.length}</dd></div>
          </dl>
        ) : (
          <div className="ov-empty ov-empty-inline">
            <p>No target selected. Choose a project or launch a quick scan to lock a scope.</p>
            <a className="button primary ov-cta" href="#/scans/new">Run a scan</a>
          </div>
        )}
      </section>

      {/* Progress & risk gauges */}
      <section className="ov-card ov-gauges" aria-label="Scan progress and overall risk">
        <div className="ov-card-head">
          <span className="ov-card-title"><ShieldCheck size={13} /> Progress &amp; risk</span>
          <span className="ov-card-aside mono">{activeScan ? "LIVE" : "IDLE"}</span>
        </div>
        <div className="ov-gauge-row">
          <Gauge
            value={progress}
            title="Scan progress"
            caption={focusScan ? `${focusScan.project} · ${scanStatus(focusScan).label}` : "No active scan"}
            muted={!focusScan}
          />
          <Gauge
            value={riskScore}
            suffix="/100"
            title="Overall risk"
            caption={`${riskLabel} · ${openFindings.length} open`}
            muted={!openFindings.length}
          />
        </div>
        {!focusScan && (
          <p className="ov-hint">No active scan — select a target or launch a quick recon.</p>
        )}
      </section>

      {/* Findings by severity / category */}
      <section className="ov-card ov-findings" aria-label="Open findings by severity and category">
        <div className="ov-card-head">
          <span className="ov-card-title"><CircleAlert size={13} /> Open findings</span>
          <a className="ov-card-link" href="#/findings?state=open">View all <ArrowUpRight size={11} /></a>
        </div>
        {openFindings.length === 0 ? (
          <div className="ov-empty">
            <ShieldCheck size={18} />
            <p>{loading ? "Loading findings…" : "No open findings yet"}</p>
            <span>Findings from source scans and pentests collect here after a run.</span>
            <a className="button primary ov-cta" href="#/scans/new">Run a scan</a>
          </div>
        ) : (
          <div className="ov-findings-body">
            <div className="ov-sev" role="list" aria-label="Severity distribution">
              {SEVERITIES.map((key) => {
                const meta = SEVERITY_META[key];
                const count = severity[key];
                const width = severity.critical ? (count / severity.critical) * 100 : count ? 12 : 0;
                return (
                  <a key={key} className="ov-sev-row" role="listitem" href={`#/findings?severity=${key}&state=open`} title={`${meta.label}: ${count} open`}>
                    <span className="ov-sev-name"><span className="signal-dot" data-tone={meta.tone} aria-hidden="true" />{meta.label}</span>
                    <span className="ov-sev-track" aria-hidden="true"><span className="ov-sev-fill" style={{ width: `${width}%`, background: meta.color }} /></span>
                    <span className="ov-sev-count mono">{count}</span>
                  </a>
                );
              })}
            </div>
            <div className="ov-cats" role="list" aria-label="Finding categories">
              {categories.map((row) => {
                const max = categories[0]?.count || 1;
                return (
                  <div key={row.label} className="ov-cat-row" role="listitem">
                    <span className="ov-cat-label truncate">{row.label}</span>
                    <span className="ov-cat-track" aria-hidden="true"><span className="ov-cat-fill" style={{ width: `${(row.count / max) * 100}%` }} /></span>
                    <span className="ov-cat-count mono">{row.count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Live activity / throughput chart */}
      <section className="ov-card ov-chart-card" aria-label="Live activity over the last 60 minutes">
        <div className="ov-card-head">
          <span className="ov-card-title"><ActivityIcon /> Live activity</span>
          <div className="ov-legend" aria-hidden="true">
            <span><i className="ov-legend-line is-red" />Events</span>
            <span><i className="ov-legend-line is-amber" />Finding signals</span>
            <span className="mono ov-card-aside">LAST 60 MIN</span>
          </div>
        </div>
        <ThroughputChart series={series} />
        <div className="ov-chart-foot">
          <span><span className="mono">{series.total}</span> events in the last hour</span>
          <a className="ov-card-link" href="#/scans">Open scans <ArrowUpRight size={11} /></a>
        </div>
      </section>

      {/* Recent runs / agent queue */}
      <section className="ov-card ov-runs" aria-label="Recent runs and agent queue">
        <div className="ov-card-head">
          <span className="ov-card-title"><Clock size={13} /> Recent runs</span>
          <a className="ov-card-link" href="#/scans">View all <ArrowUpRight size={11} /></a>
        </div>
        {runs.length === 0 ? (
          <div className="ov-empty">
            <Clock size={18} />
            <p>{loading ? "Loading runs…" : "No runs yet"}</p>
            <span>No active scan — select a target or launch a quick recon.</span>
            <a className="button primary ov-cta" href="#/scans/new">New scan</a>
          </div>
        ) : (
          <div className="ov-table-wrap">
            <table className="ov-table">
              <thead>
                <tr>
                  <th>Run ID</th>
                  <th>Target</th>
                  <th>Mode</th>
                  <th>Duration</th>
                  <th>Status</th>
                  <th className="is-num">Findings</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((scan) => {
                  const status = scanStatus(scan);
                  return (
                    <tr key={scan.id}>
                      <td><a className="ov-run-id mono" href={`#/scans/${scan.id}`} title={scan.id}>{scan.id.slice(0, 8)}</a></td>
                      <td className="truncate ov-target-cell" title={scan.root}>{scan.project}</td>
                      <td className="ov-mode" title={scan.provider ? `Provider: ${scan.provider}` : undefined}>Source</td>
                      <td className="mono ov-duration">{scan.state === "running" ? elapsedLabel(scan.startedAt) : elapsedLabel(scan.startedAt, scan.finishedAt)}</td>
                      <td><span className="ov-status" data-tone={status.tone}><span className="signal-dot" data-tone={status.tone} aria-hidden="true" />{status.label}</span></td>
                      <td className="mono is-num">{scan.findings.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {activeScan && queueTasks.length > 0 && (
          <div className="ov-queue" aria-label="Agent queue">
            <div className="ov-queue-head">
              <span className="ov-card-kicker">Agent queue</span>
              <span className="ov-queue-counts mono">
                <span data-tone="red">{runningTasks.length} running</span>
                <span data-tone="amber">{queuedTasks.length} queued</span>
                <span data-tone="emerald">{doneTasks.length} done</span>
              </span>
            </div>
            <div className="ov-queue-list">
              {[...runningTasks, ...queuedTasks].slice(0, 4).map((task) => (
                <div key={task.id} className="ov-queue-row">
                  <span className="signal-dot" data-tone={task.state === "running" ? "red" : "neutral"} aria-hidden="true" />
                  <span className="truncate">{task.title}</span>
                  <span className="ov-queue-role mono">{task.role}</span>
                </div>
              ))}
              {runningTasks.length + queuedTasks.length === 0 && <span className="ov-hint">Queue drained — wrapping up.</span>}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function ActivityIcon() {
  return (
    <svg viewBox="0 0 16 16" width={13} height={13} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.8 8.4h2.6l1.6-4.6 2.6 8.6 1.8-5 1.2 2.6h2.6" />
    </svg>
  );
}

/** Semicircular gauge with a red → amber → neutral stroke. */
function Gauge({ value, suffix = "%", title, caption, muted }: { value: number; suffix?: string; title: string; caption: string; muted?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const clamped = Math.max(0, Math.min(100, Math.round(value)));
  const radius = 56;
  const cx = 76;
  const cy = 72;
  const length = Math.PI * radius;
  const path = `M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`;
  return (
    <div className={`ov-gauge${muted ? " is-muted" : ""}`}>
      <div className="ov-gauge-graphic">
        <svg viewBox="0 0 152 82" role="img" aria-label={`${title}: ${clamped}${suffix}`}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#E53935" />
              <stop offset="52%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#A1A1AA" />
            </linearGradient>
          </defs>
          <path d={path} fill="none" strokeWidth="8" strokeLinecap="round" className="ov-gauge-track" />
          <path
            d={path}
            fill="none"
            stroke={`url(#${id})`}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={`${(clamped / 100) * length} ${length}`}
            className="ov-gauge-fill"
          />
        </svg>
        <div className="ov-gauge-value mono">
          {clamped}<span>{suffix}</span>
        </div>
      </div>
      <div className="ov-gauge-title">{title}</div>
      <div className="ov-gauge-caption truncate" title={caption}>{caption}</div>
    </div>
  );
}

type Series = { bucketMs: number; count: number; start: number; events: number[]; findingEvents: number[]; total: number };

/** Thin-line area chart with subtle gridlines, red/amber series and a hover tooltip per bucket. */
function ThroughputChart({ series }: { series: Series }) {
  const [hover, setHover] = useState<number | null>(null);
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const width = 640;
  const height = 176;
  const pad = { left: 36, right: 12, top: 14, bottom: 26 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  // Round the axis ceiling up to a multiple of 4 so gridline labels are clean integers (e.g. 0, 2, 4, 6, 8).
  const max = Math.ceil(Math.max(4, ...series.events, ...series.findingEvents) / 4) * 4;
  const step = series.count > 1 ? innerW / (series.count - 1) : innerW;
  const x = (index: number) => pad.left + index * step;
  const y = (value: number) => pad.top + innerH - (value / max) * innerH;
  const line = (values: number[]) => values.map((value, index) => `${index === 0 ? "M" : "L"} ${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
  const area = `${line(series.events)} L ${x(series.count - 1).toFixed(1)} ${(pad.top + innerH).toFixed(1)} L ${x(0).toFixed(1)} ${(pad.top + innerH).toFixed(1)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({ value: Math.round(max * ratio), y: y(max * ratio) }));
  const empty = series.total === 0;
  const hovered = hover !== null ? hover : null;
  const lastX = x(series.count - 1);
  const xLabels = [0, Math.floor((series.count - 1) / 2), series.count - 1];

  return (
    <div className="ov-chart" role="img" aria-label={empty ? "Live activity chart: no events in the last 60 minutes" : `Live activity chart: ${series.total} events in the last 60 minutes`}>
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={`${gradientId}-area`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E53935" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#E53935" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((tick, index) => (
          <g key={index}>
            <line x1={pad.left} x2={width - pad.right} y1={tick.y} y2={tick.y} className="ov-chart-grid" strokeDasharray={index === 0 ? undefined : "3 5"} />
            <text x={pad.left - 7} y={tick.y + 3.5} textAnchor="end" className="ov-chart-tick">{tick.value}</text>
          </g>
        ))}
        {!empty && <path d={area} fill={`url(#${gradientId}-area)`} />}
        {!empty && <path d={line(series.findingEvents)} fill="none" stroke="#F59E0B" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" opacity="0.9" />}
        {!empty && <path d={line(series.events)} fill="none" stroke="#E53935" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />}
        {!empty && <circle cx={lastX} cy={y(series.events.at(-1) ?? 0)} r="3" fill="#E53935" className="ov-chart-dot" />}
        {xLabels.map((index, i) => (
          <text key={index} x={x(index)} y={height - 7} textAnchor={i === 0 ? "start" : i === xLabels.length - 1 ? "end" : "middle"} className="ov-chart-tick">
            {localClock(series.start + index * series.bucketMs)}
          </text>
        ))}
        {hovered !== null && (
          <g>
            <line x1={x(hovered)} x2={x(hovered)} y1={pad.top} y2={pad.top + innerH} className="ov-chart-hover" strokeDasharray="3 4" />
            <circle cx={x(hovered)} cy={y(series.events[hovered] ?? 0)} r="3.5" fill="#E53935" className="ov-chart-dot" />
            <circle cx={x(hovered)} cy={y(series.findingEvents[hovered] ?? 0)} r="3" fill="#F59E0B" className="ov-chart-dot" />
          </g>
        )}
        {Array.from({ length: series.count }, (_, index) => {
          const left = index === 0 ? pad.left : x(index) - step / 2;
          const right = index === series.count - 1 ? width - pad.right : x(index) + step / 2;
          return (
            <rect
              key={index}
              x={left}
              y={pad.top}
              width={Math.max(1, right - left)}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(index)}
              onMouseLeave={() => setHover((current) => (current === index ? null : current))}
            />
          );
        })}
      </svg>
      {hovered !== null && (
        <div className="ov-chart-tip" style={{ left: `${(x(hovered) / width) * 100}%` }} role="status">
          <span className="ov-chart-tip-time mono">{localClock(series.start + hovered * series.bucketMs)} – {localClock(series.start + (hovered + 1) * series.bucketMs)}</span>
          <span><i className="ov-legend-line is-red" />Events <strong className="mono">{series.events[hovered] ?? 0}</strong></span>
          <span><i className="ov-legend-line is-amber" />Finding signals <strong className="mono">{series.findingEvents[hovered] ?? 0}</strong></span>
        </div>
      )}
      {empty && (
        <div className="ov-chart-empty">
          <p>No activity in the last 60 minutes</p>
          <a className="button primary ov-cta" href="#/scans/new">Run a scan</a>
        </div>
      )}
    </div>
  );
}
