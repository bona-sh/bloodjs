import React, { createContext, useContext, memo } from "react";
import { renderToString, renderToStaticMarkup } from "react-dom/server";
import { buildDashboardData, queryRows, formatCurrency } from "./dashboard-data.js";

const ThemeContext = createContext({ mode: "light", dense: false });
const AuthContext = createContext({ user: "admin@northstar.dev", role: "staff-admin" });
const LocaleContext = createContext({ currency: "USD", tz: "UTC" });

const StatusBadge = memo(function StatusBadge({ status }) {
  const cls =
    status === "active"
      ? "badge badge-ok"
      : status === "trial"
        ? "badge badge-info"
        : status === "past_due"
          ? "badge badge-danger"
          : "badge badge-muted";
  return <span className={cls}>{status.replace("_", " ")}</span>;
});

const KpiCard = memo(function KpiCard({ title, value, delta, hint }) {
  const theme = useContext(ThemeContext);
  return (
    <article className={`kpi-card kpi-${theme.mode}`}>
      <header className="kpi-title">{title}</header>
      <div className="kpi-value">{value}</div>
      <footer className="kpi-meta">
        <span className={delta.startsWith("+") ? "delta-up" : "delta-down"}>{delta}</span>
        <span className="kpi-hint">{hint}</span>
      </footer>
    </article>
  );
});

const AccountRow = memo(function AccountRow({ row, index }) {
  const theme = useContext(ThemeContext);
  const locale = useContext(LocaleContext);
  return (
    <tr className={index % 2 === 0 ? "row-even" : "row-odd"} data-id={row.id} data-dense={theme.dense ? "1" : "0"}>
      <td className="col-id">{row.id}</td>
      <td className="col-company">
        <div className="company-name">{row.company}</div>
        <div className="owner-email">
          {row.owner} &lt;{row.email}&gt;
        </div>
      </td>
      <td className="col-plan">
        <span className={`plan-pill plan-${row.plan}`}>{row.plan}</span>
      </td>
      <td className="col-status">
        <StatusBadge status={row.status} />
      </td>
      <td className="col-region">{row.region}</td>
      <td className="col-seats">{row.seats}</td>
      <td className="col-mrr" data-currency={locale.currency}>
        {formatCurrency(row.mrr)}
      </td>
      <td className="col-usage">
        <div className="usage-bar">
          <div className="usage-fill" style={{ width: `${row.usagePct}%` }} />
        </div>
        <span>{row.usagePct.toFixed(1)}%</span>
      </td>
      <td className="col-latency">{row.latencyMs}ms</td>
      <td className="col-tags">
        {row.tags.map((tag) => (
          <span key={tag} className="tag-chip">
            {tag}
          </span>
        ))}
      </td>
    </tr>
  );
});

function Sidebar({ navItems, activePage }) {
  const auth = useContext(AuthContext);
  return (
    <aside className="sidebar">
      <div className="brand">ControlPlane</div>
      <nav aria-label="Main navigation">
        <ul>
          {navItems.map((item) => (
            <li key={item.id} className={item.id === activePage ? "nav-item active" : "nav-item"}>
              <a href={`#${item.id}`}>
                <span>{item.label}</span>
                {item.badge ? <span className="nav-badge">{item.badge}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="sidebar-user">
        <strong>{auth.user}</strong>
        <span>{auth.role}</span>
      </div>
    </aside>
  );
}

function ActivityFeed({ items }) {
  return (
    <section className="activity-panel">
      <h2>Recent Activity</h2>
      <ul>
        {items.map((evt) => (
          <li key={evt.id} className={`evt-${evt.severity}`}>
            <strong>{evt.actor}</strong> ({evt.company}) {evt.action}
            <time>{evt.minutesAgo}m ago</time>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DashboardApp({ data, page, query }) {
  const visibleRows = queryRows(data.rows, query);
  const { summary } = data;
  return (
    <ThemeContext.Provider value={{ mode: page === "analytics" ? "dark" : "light", dense: page === "orders" }}>
      <AuthContext.Provider value={{ user: "ops@controlplane.io", role: "org-owner" }}>
        <LocaleContext.Provider value={{ currency: "USD", tz: "UTC" }}>
          <div className={`app-shell page-${page}`}>
            <Sidebar navItems={data.navItems} activePage={page} />
            <main className="main-content">
              <header className="topbar">
                <h1>{page.toUpperCase()} Dashboard</h1>
                <div className="query-summary">
                  Showing {visibleRows.length} / {data.rows.length} accounts (sort: {query.sortBy} {query.sortDir})
                </div>
              </header>
              <section className="kpi-grid">
                <KpiCard title="Total MRR" value={formatCurrency(summary.totalMrr)} delta="+12.4%" hint="vs last 30d" />
                <KpiCard title="Active Accounts" value={String(summary.activeCount)} delta="+4.1%" hint="healthy" />
                <KpiCard title="Trials" value={String(summary.trialCount)} delta="+9.2%" hint="converting" />
                <KpiCard title="Past Due" value={String(summary.pastDueCount)} delta="-2.8%" hint="dunning" />
              </section>
              <section className="table-section">
                <table className="accounts-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Company</th>
                      <th>Plan</th>
                      <th>Status</th>
                      <th>Region</th>
                      <th>Seats</th>
                      <th>MRR</th>
                      <th>Usage</th>
                      <th>p95</th>
                      <th>Tags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row, idx) => (
                      <AccountRow key={row.id} row={row} index={idx} />
                    ))}
                  </tbody>
                </table>
              </section>
              <ActivityFeed items={data.activity} />
            </main>
          </div>
        </LocaleContext.Provider>
      </AuthContext.Provider>
    </ThemeContext.Provider>
  );
}

const DATA = buildDashboardData(500);
const VIEWS = [
  { page: "overview", query: { status: "all", plan: "all", sortBy: "mrr", sortDir: "desc" }, staticOnly: false },
  { page: "customers", query: { status: "active", plan: "all", sortBy: "company", sortDir: "asc" }, staticOnly: false },
  { page: "orders", query: { status: "all", plan: "enterprise", sortBy: "usagePct", sortDir: "desc" }, staticOnly: true },
  { page: "analytics", query: { status: "all", plan: "all", sortBy: "latencyMs", sortDir: "desc" }, staticOnly: true },
];

export function runIteration() {
  let totalBytes = 0;
  for (let i = 0; i < VIEWS.length; i++) {
    const v = VIEWS[i];
    const el = <DashboardApp data={DATA} page={v.page} query={v.query} />;
    const html = v.staticOnly ? renderToStaticMarkup(el) : renderToString(el);
    totalBytes += html.length;
  }
  return totalBytes;
}

export function validate(result) {
  if (typeof result !== "number" || result < 400_000) {
    throw new Error("Unexpected React SSR dashboard output size: " + result);
  }
}
