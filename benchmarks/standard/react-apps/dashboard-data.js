// Deterministic SaaS dashboard dataset & query helpers shared by
// react-ssr-dashboard and preact-ssr.

function createRng(seed) {
  let s = seed | 0;
  return function next() {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  "Aria", "Liam", "Maya", "Noah", "Elena", "Owen", "Chloe", "Lucas",
  "Nora", "Ethan", "Zoe", "Mateo", "Hana", "Leo", "Clara", "Isaac",
];
const LAST_NAMES = [
  "Chen", "Patel", "Silva", "Kowalski", "Okafor", "Nakamura", "Reyes", "Lindqvist",
  "Brooks", "Kim", "Alvarez", "Mercer", "Vargas", "Haddad", "Sato", "Novak",
];
const COMPANIES = [
  "Northstar Labs", "Helios Cloud", "Redwood Systems", "Cobalt Data",
  "Verve Robotics", "Kestrel AI", "Meridian Bio", "Atlas FinTech",
  "Stratos Dev", "Quarry Analytics", "Lumen Grid", "Boreal Networks",
];
const REGIONS = ["us-east", "us-west", "eu-central", "eu-west", "ap-northeast", "sa-east"];
const PLANS = ["starter", "growth", "scale", "enterprise"];
const STATUSES = ["active", "active", "active", "trial", "past_due", "paused"];
const TAGS = ["sso", "hipaa", "soc2", "priority", "beta", "self-hosted", "annual", "api-heavy"];
const ACTIONS = [
  "upgraded seat allocation",
  "rotated production API key",
  "exported quarterly invoice",
  "enabled SAML single sign-on",
  "provisioned read replica",
  "triggered webhook replay",
];

export function buildDashboardData(rowCount = 500) {
  const rand = createRng(20260401);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];

  const rows = new Array(rowCount);
  let totalMrr = 0;
  let activeCount = 0;
  let trialCount = 0;
  let pastDueCount = 0;

  for (let i = 0; i < rowCount; i++) {
    const first = pick(FIRST_NAMES);
    const last = pick(LAST_NAMES);
    const company = `${pick(COMPANIES)} ${100 + (i % 900)}`;
    const plan = pick(PLANS);
    const status = pick(STATUSES);
    const region = pick(REGIONS);
    const seats = 5 + Math.floor(rand() * 245);
    const baseRate = plan === "enterprise" ? 95 : plan === "scale" ? 55 : plan === "growth" ? 29 : 12;
    const mrr = seats * baseRate;
    const usagePct = Math.round(rand() * 1000) / 10;
    const latencyMs = 14 + Math.floor(rand() * 190);
    const errorRate = Math.round(rand() * 350) / 100;
    const tagCount = 1 + (i % 3);
    const rowTags = [];
    for (let t = 0; t < tagCount; t++) {
      const tag = TAGS[(i + t * 3) % TAGS.length];
      if (!rowTags.includes(tag)) rowTags.push(tag);
    }

    totalMrr += mrr;
    if (status === "active") activeCount++;
    else if (status === "trial") trialCount++;
    else if (status === "past_due") pastDueCount++;

    rows[i] = {
      id: `acct_${String(i + 1).padStart(4, "0")}`,
      owner: `${first} ${last}`,
      email: `${first.toLowerCase()}.${last.toLowerCase()}${i}@example.com`,
      company,
      plan,
      status,
      region,
      seats,
      mrr,
      usagePct,
      latencyMs,
      errorRate,
      tags: rowTags,
      updatedAt: `2026-03-${String(1 + (i % 28)).padStart(2, "0")}T${String(i % 24).padStart(2, "0")}:15:00Z`,
    };
  }

  const activity = new Array(24);
  for (let i = 0; i < activity.length; i++) {
    const r = rows[(i * 19) % rows.length];
    activity[i] = {
      id: `evt_${i + 1}`,
      actor: r.owner,
      company: r.company,
      action: ACTIONS[i % ACTIONS.length],
      minutesAgo: 3 + i * 7,
      severity: i % 5 === 0 ? "warn" : "info",
    };
  }

  return {
    rows,
    activity,
    summary: {
      totalAccounts: rowCount,
      totalMrr,
      activeCount,
      trialCount,
      pastDueCount,
      avgMrr: Math.round(totalMrr / rowCount),
    },
    navItems: [
      { id: "overview", label: "Overview", badge: null },
      { id: "customers", label: "Customers", badge: String(rowCount) },
      { id: "orders", label: "Billing & Orders", badge: String(pastDueCount) },
      { id: "analytics", label: "Telemetry", badge: "live" },
    ],
  };
}

export function queryRows(rows, { status = "all", plan = "all", sortBy = "mrr", sortDir = "desc" }) {
  const filtered = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (status !== "all" && r.status !== status) continue;
    if (plan !== "all" && r.plan !== plan) continue;
    filtered.push(r);
  }
  const dir = sortDir === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    if (sortBy === "mrr") return (a.mrr - b.mrr) * dir;
    if (sortBy === "usagePct") return (a.usagePct - b.usagePct) * dir;
    if (sortBy === "latencyMs") return (a.latencyMs - b.latencyMs) * dir;
    return a.company < b.company ? -dir : a.company > b.company ? dir : 0;
  });
  return filtered;
}

export function formatCurrency(amount) {
  return "$" + String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}
