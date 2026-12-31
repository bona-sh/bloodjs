import { createContext } from "preact";
import { useContext } from "preact/hooks";
import { renderToString } from "preact-render-to-string";
import { buildDashboardData, queryRows, formatCurrency } from "./dashboard-data.js";

const ThemeContext = createContext({ mode: "light", dense: false });
const AuthContext = createContext({ user: "admin@northstar.dev", role: "staff-admin" });
const LocaleContext = createContext({ currency: "USD", tz: "UTC" });

function StatusBadge({ status }) {
  const cls =
    status === "active"
      ? "badge badge-ok"
      : status === "trial"
        ? "badge badge-info"
        : status === "past_due"
          ? "badge badge-danger"
          : "badge badge-muted";
  return <span class={cls}>{status.replace("_", " ")}</span>;
}

function KpiCard({ title, value, delta, hint }) {
  const theme = useContext(ThemeContext);
  return (
    <article class={`kpi-card kpi-${theme.mode}`}>
      <header class="kpi-title">{title}</header>
      <div class="kpi-value">{value}</div>
      <footer class="kpi-meta">
        <span class={delta.startsWith("+") ? "delta-up" : "delta-down"}>{delta}</span>
        <span class="kpi-hint">{hint}</span>
      </footer>
    </article>
  );
}

function AccountRow({ row, index }) {
  const theme = useContext(ThemeContext);
  const locale = useContext(LocaleContext);
  return (
    <tr class={index % 2 === 0 ? "row-even" : "row-odd"} data-id={row.id} data-dense={theme.dense ? "1" : "0"}>
      <td class="col-id">{row.id}</td>
      <td class="col-company">
        <div class="company-name">{row.company}</div>
        <div class="owner-email">
          {row.owner} &lt;{row.email}&gt;
        </div>
      </td>
      <td class="col-plan">
        <span class={`plan-pill plan-${row.plan}`}>{row.plan}</span>
      </td>
      <td class="col-status">
        <StatusBadge status={row.status} />
      </td>
      <td class="col-region">{row.region}</td>
      <td class="col-seats">{row.seats}</td>
      <td class="col-mrr" data-currency={locale.currency}>
        {formatCurrency(row.mrr)}
      </td>
      <td class="col-usage">
        <div class="usage-bar">
          <div class="usage-fill" style={{ width: `${row.usagePct}%` }} />
        </div>
        <span>{row.usagePct.toFixed(1)}%</span>
      </td>
      <td class="col-latency">{row.latencyMs}ms</td>
      <td class="col-tags">
        {row.tags.map((tag) => (
          <span key={tag} class="tag-chip">
            {tag}
          </span>
        ))}
      </td>
    </tr>
  );
}

function Sidebar({ navItems, activePage }) {
  const auth = useContext(AuthContext);
  return (
    <aside class="sidebar">
      <div class="brand">ControlPlane</div>
      <nav aria-label="Main navigation">
        <ul>
          {navItems.map((item) => (
            <li key={item.id} class={item.id === activePage ? "nav-item active" : "nav-item"}>
              <a href={`#${item.id}`}>
                <span>{item.label}</span>
                {item.badge ? <span class="nav-badge">{item.badge}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div class="sidebar-user">
        <strong>{auth.user}</strong>
        <span>{auth.role}</span>
      </div>
    </aside>
  );
}

function ActivityFeed({ items }) {
  return (
    <section class="activity-panel">
      <h2>Recent Activity</h2>
      <ul>
        {items.map((evt) => (
          <li key={evt.id} class={`evt-${evt.severity}`}>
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
          <div class={`app-shell page-${page}`}>
            <Sidebar navItems={data.navItems} activePage={page} />
            <main class="main-content">
              <header class="topbar">
                <h1>{page.toUpperCase()} Dashboard</h1>
                <div class="query-summary">
                  Showing {visibleRows.length} / {data.rows.length} accounts (sort: {query.sortBy} {query.sortDir})
                </div>
              </header>
              <section class="kpi-grid">
                <KpiCard title="Total MRR" value={formatCurrency(summary.totalMrr)} delta="+12.4%" hint="vs last 30d" />
                <KpiCard title="Active Accounts" value={String(summary.activeCount)} delta="+4.1%" hint="healthy" />
                <KpiCard title="Trials" value={String(summary.trialCount)} delta="+9.2%" hint="converting" />
                <KpiCard title="Past Due" value={String(summary.pastDueCount)} delta="-2.8%" hint="dunning" />
              </section>
              <section class="table-section">
                <table class="accounts-table">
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
  { page: "overview", query: { status: "all", plan: "all", sortBy: "mrr", sortDir: "desc" } },
  { page: "customers", query: { status: "active", plan: "all", sortBy: "company", sortDir: "asc" } },
  { page: "orders", query: { status: "all", plan: "enterprise", sortBy: "usagePct", sortDir: "desc" } },
  { page: "analytics", query: { status: "all", plan: "all", sortBy: "latencyMs", sortDir: "desc" } },
];

export function runIteration() {
  let totalBytes = 0;
  for (let i = 0; i < VIEWS.length; i++) {
    const v = VIEWS[i];
    const html = renderToString(<DashboardApp data={DATA} page={v.page} query={v.query} />);
    totalBytes += html.length;
  }
  return totalBytes;
}

export function validate(result) {
  if (typeof result !== "number" || result < 400_000) {
    throw new Error("Unexpected Preact SSR dashboard output size: " + result);
  }
}
