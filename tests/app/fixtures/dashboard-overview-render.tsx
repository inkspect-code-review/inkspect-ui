import "./dashboard-test-dom";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { parseHTML } from "linkedom";
import { renderToStaticMarkup } from "react-dom/server";
import type { FindingRow } from "@inkspect/core/lib/findings";
import { buildOverview } from "@inkspect/core/lib/review-overview";
import { DashboardOverview, type InitialReviewOverview } from "../../../src/components/dashboard-overview";
import { AutomaticReviewSettings } from "../../../src/components/automatic-review-settings";
import { NotificationProvider } from "../../../src/components/notification-toast";
import { DashboardWidgetsProvider } from "../../../src/components/dashboard-edition";
import { ReviewReportView } from "../../../src/components/review-report";
import { reviewReportFixture } from "./review-report-fixture";
import { ReviewFix } from "../../../src/components/review-fix";
import { CodePanel, patchLines } from "../../../src/components/review-inspection";
import { ReviewWorkspace } from "../../../src/components/review-workspace";
import { RepositoriesWorkspace } from "../../../src/components/repositories-workspace";
import { FindingsPanel, FindingsTimeline } from "../../../src/components/findings-panel";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

const repositories = [{ id: 11, fullName: "example/first", private: false }, { id: 22, fullName: "example/second", private: true }];

const summary = { memberCount: 2, asOf: "2026-11-17T12:00:00Z" };
const empty = buildOverview([], new Map(), { now: new Date(summary.asOf), unavailable: 0 });
const review = {
  id: "J-example", repositoryId: 1, repository: "example/app", number: 3,
  url: "https://github.com/example/app/pull/3", status: "completed", createdAt: summary.asOf,
  decision: "ready_for_review" as const, findings: 0, severities: { critical: 0, high: 0, medium: 0, low: 0 },
};
const populated: InitialReviewOverview = { ...empty, totals: { ...empty.totals, reviews: 1, completed: 1, repositories: 1 }, recent: [review], latest: review, realtime_channel: "workspace-one" };
const render = (initialOverview?: InitialReviewOverview) => renderToStaticMarkup(<DashboardOverview organizationId="workspace-one" summary={summary} initialOverview={initialOverview} />);

test("an optional overview card leads the dashboard summary row", () => {
  for (const overview of [empty, populated, undefined]) {
    const html = renderToStaticMarkup(<DashboardWidgetsProvider value={{ overviewCard: <aside id="extra-card" /> }}>
      <DashboardOverview organizationId="workspace-one" summary={summary} initialOverview={overview} />
    </DashboardWidgetsProvider>);
    const card = parseHTML(html).document.querySelector("#extra-card");
    assert.ok(card);
    if (overview === populated) {
      const row = card.parentElement;
      assert.ok(row);
      assert.ok(row.matches('nav[aria-label="Workspace overview"]'));
      assert.equal(row.children.length, 4);
      assert.equal(row.firstElementChild, card);
      assert.doesNotMatch(row.textContent ?? "", /Repositories reviewed/);
    } else {
      assert.ok(card.nextElementSibling?.matches('section[aria-labelledby="start-review-heading"], [role="status"]'));
    }
  }
});

test("a wide overview widget shares the row with completed reviews and open findings", () => {
  const html = renderToStaticMarkup(<DashboardWidgetsProvider value={{ overviewCard: <aside id="extra-card" />, wideOverviewCard: true }}>
    <DashboardOverview organizationId="workspace-one" summary={summary} initialOverview={populated} />
  </DashboardWidgetsProvider>);
  const row = parseHTML(html).document.querySelector('nav[data-wide="true"]');
  assert.equal(row?.firstElementChild?.id, "extra-card");
  assert.deepEqual(Array.from(row!.querySelectorAll("a"), card => card.firstElementChild?.textContent), ["Completed reviews", "Open findings"]);
});

test("each dashboard metric links to its workspace view", () => {
  const { document } = parseHTML(render(populated));
  const cards = document.querySelectorAll('nav[aria-label="Review metrics"] > a');
  assert.deepEqual(Array.from(cards, card => [card.firstElementChild?.textContent, card.getAttribute("href")]), [
    ["Completed reviews", "/dashboard?view=reviews"],
    ["Open findings", "/dashboard?view=findings&status=open"],
    ["Reviews without blockers", "/dashboard?view=reviews"],
    ["Repositories reviewed", "/dashboard?view=repositories"],
  ]);
});

test("the findings timeline groups local review days and preserves server sort order", t => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-26T23:05:00") });
  const dates = ["2026-11-26T23:00:00", "2026-11-26T00:01:00", "2026-11-25T23:59:00", "2026-11-26T08:00:00", "invalid"];
  const findings = dates.map((createdAt, ordinal) => ({
    repositoryId: 11, repository: "example/first", id: "F-test", jobId: "J-test", ordinal: ordinal + 1,
    title: "Finding " + ordinal, path: "file.ts", line: 4, pullNumber: 1, advisory: false, severity: "high", createdAt,
  }));
  const states = [
    { status: "open", source: "latest_review" },
    { status: "resolved", source: "manual" },
    { status: "resolved", source: "verified_fix" },
    { status: "not_detected", source: "latest_review" },
  ] as const;
  const rows = findings.map((finding, i) => ({ ...finding, resolution: states[i] }));
  const html = renderToStaticMarkup(<FindingsTimeline organizationId="workspace-one" findings={rows} />);
  const { document } = parseHTML(html);
  const groups = [...document.querySelectorAll('ol[aria-label="Finding results"] > li')];
  assert.deepEqual(groups.map(group => group.querySelectorAll("h4").length), [2, 1, 1, 1]);
  assert.deepEqual(groups.map(group => group.querySelector("h3")?.textContent), ["Today", "Yesterday", "Today", "Unknown date"]);
  assert.deepEqual(groups.map(group => group.querySelector("header > span")?.textContent), ["2 findings", "1 finding", "1 finding", "1 finding"]);
  const items = [...document.querySelectorAll('ol[aria-label="Finding results"] ul > li')];
  assert.equal(items[0].querySelector('[data-status="open"]')?.textContent, "Open");
  assert.equal(items[0].querySelector('button[aria-label^="Mark as resolved"]')?.textContent, "Mark resolved");
  assert.equal(items[1].querySelector('[data-status="resolved"]')?.textContent, "Resolved");
  assert.ok(items[1].querySelector('button[aria-label^="Undo manual resolution"]'));
  assert.equal(items[2].querySelector('button[aria-label^="Undo manual resolution"]'), null);
  assert.equal(items[3].querySelector('[data-status="not_detected"]')?.textContent, "Not detected in latest review");
  assert.equal(items[3].querySelector('button[aria-label^="Mark as resolved"]'), null);
  assert.match(items[4].textContent ?? "", /Status unavailable/);
  assert.equal(groups[0].querySelector("time")?.textContent, "5m");
  assert.equal(groups[0].querySelector('[data-severity="high"] > span')?.textContent, "P1");
  assert.equal(groups[0].querySelectorAll('button[aria-haspopup="dialog"]').length, 2);
  assert.deepEqual([...document.querySelectorAll("time")].map(time => time.getAttribute("dateTime")), dates.slice(0, 4));
});

test("read-only findings link to the originating review and display the status without a write action", async t => {
  const row = { id: "F1", jobId: "6e0f8498-0590-448f-85ef-cb8129656822", repositoryId: 11, repository: "example/first",
    ordinal: 1, title: "Missing guard", severity: "high", path: "src/main.ts", line: 7, advisory: false, pullNumber: 4,
    createdAt: "2026-11-27T12:00:00.123456Z", resolution: { status: "open", source: "latest_review" } as const, readOnly: true };
  const { document } = parseHTML(renderToStaticMarkup(<FindingsTimeline organizationId="example" findings={[row]} />));
  assert.equal(document.querySelector('[data-status="open"]')?.textContent, "Open");
  assert.ok(document.querySelector("h4 a")?.getAttribute("href")?.includes(row.jobId));
  assert.equal(document.querySelector('button[aria-label^="Mark as resolved"]'), null);
  const closed = { ...row, ordinal: 2, id: "F2", title: "Reopened guard", resolution: { status: "resolved", source: "github_thread" } as const };
  const doc = dashboardDocument(t);
  const root = createRoot(doc.getElementById("dashboard")!);
  const render = (rows: FindingRow[]) => act(async () => root.render(<FindingsTimeline organizationId="example" findings={rows} />));
  try {
    await render([closed, row]);
    const group = doc.querySelector("details");
    assert.ok(group);
    assert.equal(group.hasAttribute("open"), false);
    assert.equal(group.querySelector("summary")?.textContent, "Resolved on GitHub (1)");
    assert.equal(group.querySelectorAll("h4").length, 1);
    assert.equal(doc.querySelector('[data-finding-status="open"]')?.closest("details"), null);
    const originalHref = group.querySelector("h4 a")?.getAttribute("href");
    assert.ok(originalHref);
    await render([{ ...closed, resolution: row.resolution }, row]);
    assert.equal(doc.querySelector("details"), null);
    assert.equal(doc.querySelectorAll('[data-finding-status="open"]').length, 2);
    const reopenedLink = [...doc.querySelectorAll("h4 a")].find(link => link.textContent === closed.title);
    assert.equal(reopenedLink?.getAttribute("href"), originalHref);
  } finally { await act(async () => root.unmount()); }

});

test("findings links select the requested status and default to all history", () => {
  for (const [query, label] of [["status=open", "Open"], ["", "All history"], ["status=invalid", "All history"]]) {
    const html = renderToStaticMarkup(<SearchParamsContext.Provider value={new URLSearchParams(query)}>
      <FindingsPanel organizationId="workspace-one" workspaceName="Example" connected canManage repositories={[{ id: 11, full_name: "example/first", private: false }]} />
    </SearchParamsContext.Provider>);
    assert.equal(parseHTML(html).document.querySelector("#findings-status")?.getAttribute("aria-label"), `Status: ${label}`);
  }
});

test("findings links select a connected repository and ignore unknown IDs", () => {
  for (const [query, label] of [["repositoryId=11", "example/first"], ["repositoryId=999", "All repositories"]]) {
    const html = renderToStaticMarkup(<SearchParamsContext.Provider value={new URLSearchParams(query)}>
      <FindingsPanel organizationId="workspace-one" workspaceName="Example" connected canManage repositories={[{ id: 11, full_name: "example/first", private: false }]} />
    </SearchParamsContext.Provider>);
    assert.equal(parseHTML(html).document.querySelector("#findings-repository")?.getAttribute("aria-label"), `Repository: ${label}`);
  }
});

test("dashboard repository rows link to their own details", () => {
  const html = renderToStaticMarkup(<DashboardOverview organizationId="workspace-one" summary={summary} initialOverview={empty} github={{ configured: true, canManage: true, dismissed: false, connections: [], repositories }} />);
  for (const repo of repositories) {
    assert.match(html, new RegExp(`<a[^>]+href="/dashboard\\?view=repositories&amp;repositoryId=${repo.id}"[^>]*>[^]*?<strong>${repo.fullName}</strong>[^]*?</a>`));
  }
});

test("repository header action receives the selected repository", () => {
  const action = ({ repositoryId, repositoryName }: { repositoryId: number; repositoryName: string }) => <button data-repository={repositoryId}>{repositoryName}</button>;
  const html = renderToStaticMarkup(<DashboardWidgetsProvider value={{ ReviewRepositoryAction: action }}>
    <SearchParamsContext.Provider value={new URLSearchParams("repositoryId=22")}>
      <RepositoriesWorkspace organizationId="workspace-one" repositories={repositories} canManage={false} />
    </SearchParamsContext.Provider>
  </DashboardWidgetsProvider>);
  assert.equal(parseHTML(html).document.querySelector('header button[data-repository="22"]')?.textContent, "example/second");
});

test("repository URLs select the requested repository and fall back for invalid links", () => {
  for (const [query, name] of [["repositoryId=22", "second"], ["", "first"], ["repositoryId=missing", "first"], ["repositoryId=999", "first"]]) {
    const html = renderToStaticMarkup(<SearchParamsContext.Provider value={new URLSearchParams(query)}><RepositoriesWorkspace organizationId="workspace-one" repositories={repositories} canManage={true} /></SearchParamsContext.Provider>);
    assert.match(html, new RegExp(`<h2>${name}</h2>`));
    assert.match(html, new RegExp(`aria-current="true"[^>]+href="[^"]*repositoryId=${name === "second" ? 22 : 11}`));
    assert.match(html, /href="[^"]*repositoryId=22/);
  }
});

test("additional repository details share the browser and connected records take precedence", () => {
  const additional = [repositories[0], { id: 33, fullName: "example/library", private: false }]
    .map(repo => ({ ...repo, detail: <h2>Library entry {repo.id}</h2> }));
  for (const [connected, query, heading, count] of [
    [true, "", "first", 3], [true, "repositoryId=11", "first", 3],
    [true, "repositoryId=33", "Library entry 33", 3], [false, "", "Library entry 11", 2],
  ] as const) {
    const html = renderToStaticMarkup(<SearchParamsContext.Provider value={new URLSearchParams(query)}>
      <RepositoriesWorkspace organizationId="workspace-one" repositories={connected ? repositories : []} connected={connected}
        additionalRepositories={additional} canManage={false} />
    </SearchParamsContext.Provider>);
    const { document } = parseHTML(html);
    const browser = document.querySelector('aside[aria-label="Repository browser"]')!;
    assert.equal(browser.querySelectorAll("li").length, count);
    assert.equal(document.querySelector("h2")?.textContent, heading);
    assert.equal(browser.querySelector('button[aria-label="Star example/library"]'), null);
    assert.equal(!!browser.querySelector('button[aria-label="Star example/first"]'), connected);
  }
});

test("initial populated overview includes metrics, activity and recent reviews on the first render", () => {
  const html = render(populated);
  for (const label of ["Completed reviews", "Review activity", "Recent reviews", "Your repositories"]) assert.ok(html.includes(label));
  assert.doesNotMatch(html, /Loading your reviews|Bring your code into focus/);
  assert.ok(html.indexOf("Recent reviews") < html.indexOf("Your repositories"));
  assert.match(html, /\u00a0/); // Reserve the row for a title fetched after hydration.
});

test("empty initial overview shows its final empty state immediately", () => {
  const html = render(empty);
  assert.match(html, /Bring your code into focus/);
  assert.doesNotMatch(html, /Loading your reviews|Recent reviews/);
});

test("consumers without initial data retain client loading", () => {
  assert.match(render(), /Loading your reviews/);
});

test("server and browser time zones cannot change initial timestamps", () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = "Pacific/Honolulu";
    const html = render(populated);
    process.env.TZ = "Asia/Tokyo";
    assert.equal(render(populated), html);
    assert.match(html, /12:00 PM UTC/);
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

function dashboardDocument(t: TestContext) {
  document.body.innerHTML = "<div id='dashboard'></div>";
  t.after(() => { document.body.innerHTML = ""; });
  return document;
}

test("unavailable freshness shows a warning for the recorded snapshot", async t => {
  const doc = dashboardDocument(t);
  const root = createRoot(doc.getElementById("dashboard")!);
  try {
    await act(async () => root.render(<ReviewReportView value={reviewReportFixture()} />));
    const viewport = doc.querySelector('[data-slot="toast-viewport"]');
    assert.match(viewport?.textContent ?? "", /Current PR freshness could not be checked/);
    assert.match(doc.querySelector('article[aria-label="Review report"]')?.textContent ?? "", /recorded snapshot/);
  } finally { await act(async () => root.unmount()); }
});

test("mixed report statuses preserve the original ordinal for each resolution action", async t => {
  const doc = dashboardDocument(t);
  const root = createRoot(doc.getElementById("dashboard")!);
  const value = reviewReportFixture();
  const first = value.report.findings[0];
  const second = { ...first, id: "F2", title: "Second finding" };
  value.report.findings.push(second);
  const open = { status: "open", source: "latest_review" } as const;
  const closed = { status: "resolved", source: "github_thread" } as const;
  const sent: { findingId: string; ordinal: number }[] = [];
  t.mock.method(globalThis, "fetch", async (_input: unknown, init: RequestInit) => {
    const { findingId, ordinal } = JSON.parse(String(init.body));
    sent.push({ findingId, ordinal });
    return Response.json({ resolution: { status: "resolved", source: "manual" } });
  });
  const render = (statuses: typeof value.finding_statuses) => act(async () => root.render(
    <ReviewReportView value={{ ...value, finding_statuses: statuses }} organizationId="example" />));
  try {
    for (const [statuses, visible, hidden] of [
      [[closed, open], second, first], [[open, closed], first, second],
    ] as const) {
      await render([...statuses]);
      const group = doc.querySelector("#review-findings details:has(article)");
      assert.ok(group);
      assert.equal(group.hasAttribute("open"), false);
      assert.deepEqual([...group.querySelectorAll("h4")].map(h => h.textContent), [hidden.title]);
      const button = doc.querySelector<HTMLButtonElement>(`button[aria-label="Mark as resolved: ${visible.title}"]`);
      assert.ok(button);
      assert.equal(button.closest("details"), null);
      await act(async () => button.click());
    }
    assert.deepEqual(sent, [{ findingId: second.id, ordinal: 2 }, { findingId: first.id, ordinal: 1 }]);
  } finally { await act(async () => root.unmount()); }
});

test("a stale report rechecks the current PR without starting a fix and opens its queued review", async t => {
  const doc = dashboardDocument(t);
  const root = createRoot(doc.getElementById("dashboard")!);
  let latest: { id: string; status: string } | null = null;
  const request = t.mock.fn(async () => ({ available: false, pr_open: true, pr_ready: false, review_stale: true, latest_review: latest, fix: null }));
  const navigate = t.mock.fn();
  const button = () => doc.querySelector<HTMLButtonElement>('aside button')!;
  try {
    await act(async () => root.render(<ReviewFix jobId="old" pullUrl="https://github.com/team/repo/pull/3" openFindingCount={1} request={request} onReviewLatest={navigate} />));
    assert.equal(button().textContent, "Check again");
    assert.equal(button().disabled, false);
    assert.equal(button().querySelector("svg"), null);
    assert.match(doc.body.textContent!, /New review/);
    latest = { id: "current", status: "queued" };
    await act(async () => button().click());
    assert.equal(button().textContent, "View latest review");
    await act(async () => button().click());
    assert.equal(navigate.mock.calls[0].arguments[0], "current");
    assert.equal(request.mock.callCount(), 2);
    for (const call of request.mock.calls) {
      assert.deepEqual(Array.from(call.arguments).slice(0, 3), ["fix", { jobId: "old", checkPull: "1" }, undefined]);
    }
  } finally { await act(async () => root.unmount()); }
});

test("workspace settings show the saved per-PR limit and restrict edits to managers", async t => {
  const doc = dashboardDocument(t);
  const root = createRoot(doc.getElementById("dashboard")!);
  let canManage = true;
  t.mock.method(globalThis, "fetch", async () => Response.json({
    automatic: true, automatic_round_limit: canManage ? 5 : 0, can_manage: canManage,
    auto_fix: false, ignored_authors: [], check_threshold: "P0",
  }));
  try {
    for (const manage of [true, false]) {
      canManage = manage;
      const org = manage ? "admin-workspace" : "member-workspace";
      await act(async () => root.render(<NotificationProvider>
        <AutomaticReviewSettings key={org} organizationId={org} />
      </NotificationProvider>));
      const input = doc.querySelector<HTMLInputElement>("#automatic-round-limit")!;
      assert.equal(input.value, manage ? "5" : "0");
      assert.equal(input.disabled, !manage);
      assert.equal(input.getAttribute("min"), "0");
      assert.match(input.closest("form")!.textContent ?? "", /Each PR has its own count/);
    }
  } finally { await act(async () => root.unmount()); }
});

test("the sidebar shows saved workspace review settings and keeps the settings link on failure", async t => {
  const doc = dashboardDocument(t);
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const endpoint = new URL(url, "https://example.test");
    assert.equal(endpoint.pathname, "/api/review-settings");
    return endpoint.searchParams.get("organizationId") === "one"
      ? Response.json({ automatic: false, auto_fix: true, check_threshold: "P2", can_manage: false })
      : new Response(null, { status: 403 });
  });
  const root = createRoot(doc.getElementById("dashboard")!);
  try {
    for (const [id, expected] of [["one", ["Off", "On", "Medium and above"]], ["two", Array(3).fill("Unavailable")]] as const) {
      await act(async () => root.render(<DashboardOverview organizationId={id} summary={summary} initialOverview={populated} />));
      const panel = doc.querySelector('aside section[aria-labelledby="dashboard-review-settings"]');
      assert.ok(panel);
      assert.deepEqual(Array.from(panel.querySelectorAll("dd"), item => item.textContent), expected);
      if (id === "one") assert.equal(panel.querySelectorAll('[role="switch"][disabled]').length, 2);
      assert.equal(panel.querySelector("a")?.getAttribute("href"), "/dashboard?view=settings");
    }
  } finally { await act(async () => root.unmount()); }
});

test("focus and new server snapshots preserve workspace controls and drafts", async t => {
  const doc = dashboardDocument(t);
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.match(url, /review-settings/);
    reads++;
    return Response.json({ automatic: true, auto_fix: false, check_threshold: "P2", can_manage: true });
  });
  const root = createRoot(doc.getElementById("dashboard")!);
  const show = (snapshot: InitialReviewOverview) => act(async () => root.render(
    <DashboardWidgetsProvider value={{ overviewCard: <input aria-label="Widget draft" /> }}>
      <DashboardOverview organizationId="one" summary={summary} initialOverview={{ ...snapshot, realtime_channel: "workspace-one" }} />
    </DashboardWidgetsProvider>
  ));
  try {
    await show(empty);
    const draft = doc.querySelector<HTMLInputElement>('input[aria-label="Widget draft"]')!;
    const toggle = doc.querySelector("#dashboard-automatic");
    assert.ok(toggle);
    draft.value = "draft";
    await act(async () => { window.dispatchEvent(new window.Event("focus")); });
    await show({ ...populated, asOf: "2026-11-18T12:00:00Z" });
    assert.equal(doc.querySelector('input[aria-label="Widget draft"]'), draft);
    assert.equal(draft.value, "draft");
    assert.equal(doc.querySelector("#dashboard-automatic"), toggle);
    assert.equal(reads, 1);
    assert.match(doc.querySelector('nav[aria-label="Workspace overview"]')!.textContent!, /Completed reviews/);
  } finally { await act(async () => root.unmount()); }
});

test("dashboard switches save each workspace setting and reflect the confirmed result", async t => {
  const doc = dashboardDocument(t);
  const settings = { automatic: false, auto_fix: true, check_threshold: "P2", can_manage: true };
  const updates: object[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "/api/review-settings?organizationId=one");
    if (init.method === "POST") {
      const update = JSON.parse(String(init.body));
      updates.push(update);
      Object.assign(settings, update);
    }
    return Response.json(settings);
  });
  const root = createRoot(doc.getElementById("dashboard")!);
  try {
    await act(async () => root.render(<DashboardOverview organizationId="one" summary={summary} initialOverview={populated} />));
    for (const [field, expected] of [["automatic", true], ["auto_fix", false]] as const) {
      const control = doc.querySelector<HTMLButtonElement>(`#dashboard-${field}`)!;
      assert.equal(control.getAttribute("role"), "switch");
      await act(async () => control.click());
      assert.equal(control.getAttribute("aria-checked"), String(expected));
    }
    assert.deepEqual(updates, [{ automatic: true }, { auto_fix: false }]);
  } finally { await act(async () => root.unmount()); }
});

test("a channel-less snapshot bootstraps a subscription and refreshes on a review event", async t => {
  const document = dashboardDocument(t);
  const previousKey = process.env.NEXT_PUBLIC_PUBB_APP_KEY;
  process.env.NEXT_PUBLIC_PUBB_APP_KEY = "dashboard-test";
  t.after(() => {
    if (previousKey === undefined) delete process.env.NEXT_PUBLIC_PUBB_APP_KEY;
    else process.env.NEXT_PUBLIC_PUBB_APP_KEY = previousKey;
  });
  const sockets: TestSocket[] = [];
  class TestSocket {
    onmessage?: (event: { data: string }) => void;
    constructor() { sockets.push(this); }
    close() {}
  }
  const socketDescriptor = Object.getOwnPropertyDescriptor(globalThis, "WebSocket")!;
  Object.defineProperty(globalThis, "WebSocket", { configurable: true, value: TestSocket });
  t.after(() => Object.defineProperty(globalThis, "WebSocket", socketDescriptor));
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let overviewRequests = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    if (url.includes("/api/review-settings?")) return Response.json({ automatic: true, auto_fix: false, check_threshold: "P0" });
    assert.match(url, /action=overview/);
    overviewRequests++;
    return Response.json({ ...empty, realtime_channel: "channel" });
  });
  const root = createRoot(document.getElementById("dashboard")!);
  try {
    await act(async () => root.render(<DashboardOverview organizationId="workspace-one" summary={summary} initialOverview={empty} />));
    assert.equal(overviewRequests, 1);
    const [socket] = sockets;
    assert.ok(socket?.onmessage);
    await act(async () => {
      socket.onmessage!({ data: JSON.stringify({ channel: "channel", data: JSON.stringify({ name: "review.changed" }) }) });
      t.mock.timers.tick(1500);
    });
    assert.equal(overviewRequests, 2);
  } finally { await act(async () => root.unmount()); }
});

test("the review composer retries the failed job when the server selected its model", async t => {
  const document = dashboardDocument(t);
  const repo = { id: 17, full_name: "example/app", private: true };
  const pull = { number: 3, url: "https://github.com/example/app/pull/3", title: "Example", draft: false, head: "b".repeat(40), base_tip: "a".repeat(40) };
  const previous = {
    job: { id: "J-" + "1".repeat(32), status: "failed", created_at: summary.asOf },
    snapshot: { ...pull, repository_id: String(repo.id), review_model_id: "example-model" },
  };
  const submissions: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    switch (new URL(url, "https://example.test").searchParams.get("action")) {
      case "repositories": return Response.json({ repositories: [repo] });
      case "history": return Response.json({ reviews: [] });
      case "jobs": return Response.json({ reviews: [previous] });
      case "configuration": return Response.json({ execution_mode: "api", byok_credential_id: "" });
      case "pulls": return Response.json({ pulls: [pull], has_more: false });
      case "pull-title": return Response.json({ title: pull.title });
      case "activity": return Response.json({ events: [], next_cursor: 0, has_more: false });
      case "start":
        submissions.push(JSON.parse(String(init.body)));
        return Response.json({ ...previous, job: { ...previous.job, id: "J-" + "2".repeat(32), status: "queued" } });
      default: throw new Error("Unexpected review request");
    }
  });
  const root = createRoot(document.getElementById("dashboard")!);
  const button = (label: string) => {
    const match = Array.from(document.querySelectorAll("button")).find(item => item.textContent === label);
    assert.ok(match, `Expected button ${label}`);
    return match;
  };
  try {
    await act(async () => root.render(<ReviewWorkspace organizationId="workspace-one" initialRepositories={[repo]} />));
    await act(async () => button("New review").click());
    await act(async () => {
      const composer = document.querySelector("#review-composer")!;
      assert.equal(composer.getAttribute("role"), "dialog");
      assert.ok(!document.getElementById("dashboard")!.contains(composer));
      assert.ok(document.querySelector('nav[aria-label="Review history"]'));
      Array.from(composer.querySelectorAll("button")).find(item => item.textContent === "Retry review")!.click();
    });
    assert.deepEqual(submissions, [{ number: pull.number, base_tip: pull.base_tip, head: pull.head, retry_of: previous.job.id }]);
  } finally { await act(async () => root.unmount()); }
});

test("retrying from a failed review confirms its repository, PR and commit without opening the composer", async t => {
  const document = dashboardDocument(t);
  const repos = [{ id: 11, full_name: "example/first" }, { id: 22, full_name: "example/second" }];
  const failed = {
    job: { id: "J-" + "1".repeat(32), status: "failed", created_at: summary.asOf },
    snapshot: { repository_id: "22", url: "https://github.com/example/second/pull/7", title: "Test PR", base_tip: "a".repeat(40), head: "c".repeat(40) },
  };
  const next = { ...failed, job: { ...failed.job, id: "J-" + "2".repeat(32), status: "queued" } };
  const submissions: unknown[] = [];
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const query = new URL(url, "https://example.test").searchParams;
    const action = query.get("action")!;
    requests.push(action);
    switch (action) {
      case "repositories": return Response.json({ repositories: repos });
      case "history": return Response.json({ reviews: submissions.length ? [next, failed] : [failed] });
      case "activity": return Response.json({ events: [], next_cursor: 0, has_more: false });
      case "start":
        submissions.push([query.get("repositoryId"), JSON.parse(String(init.body))]);
        return Response.json(next);
      default: throw new Error("Unexpected review request: " + action);
    }
  });
  const root = createRoot(document.getElementById("dashboard")!);
  const retry = () => Array.from(document.querySelectorAll("button")).find(item => item.textContent === "Retry review")!;
  try {
    await act(async () => root.render(<ReviewWorkspace organizationId="workspace-one" />));
    await act(async () => retry().click());
    const dialog = () => document.querySelector('[role="alertdialog"]');
    assert.match(dialog()?.textContent || "", /Retry review for PR #7/);
    assert.match(dialog()!.textContent!, /ccccccc/);
    assert.deepEqual(submissions, []);
    await act(async () => Array.from(dialog()!.querySelectorAll("button")).find(item => item.textContent === "Cancel")!.click());
    assert.equal(dialog(), null);
    assert.deepEqual(submissions, []);
    await act(async () => retry().click());
    await act(async () => dialog()!.querySelector<HTMLButtonElement>('button[aria-label="Start review"]')!.click());
    assert.deepEqual(submissions, [["22", { number: 7, base_tip: failed.snapshot.base_tip, head: failed.snapshot.head, retry_of: failed.job.id }]]);
    assert.equal(requests.includes("pulls"), false);
    assert.equal(document.querySelector("#review-composer"), null);
    assert.match(document.body.textContent!, /Review queued/);
  } finally { await act(async () => root.unmount()); }
});

for (const state of ["closed", "merged", "closed-during-retry"]) {
  test(`failed review shows the PR state and hides retry: ${state}`, async t => {
    const document = dashboardDocument(t);
    const repo = { id: 22, full_name: "example/second" };
    const stale = state === "closed-during-retry";
    const failed = {
      job: { id: "J-" + "1".repeat(32), status: "failed", created_at: summary.asOf },
      snapshot: { repository_id: "22", url: "https://github.com/example/second/pull/7", title: "Test PR", base_tip: "a".repeat(40), head: "c".repeat(40) },
      pull_state: stale ? "open" : state,
    };
    const requests: string[] = [];
    t.mock.method(globalThis, "fetch", async (url: string) => {
      const action = new URL(url, "https://example.test").searchParams.get("action")!;
      requests.push(action);
      switch (action) {
        case "repositories": return Response.json({ repositories: [repo] });
        case "history": return Response.json({ reviews: [failed] });
        case "activity": return Response.json({ events: [] });
        case "start": return Response.json({ error: "The pull request changed." }, { status: 409 });
        case "pull-request": return Response.json({ state: "closed" });
        default: throw Error("Unexpected request: " + action);
      }
    });
    const root = createRoot(document.getElementById("dashboard")!);
    const retry = () => Array.from(document.querySelectorAll("button")).find(item => item.textContent === "Retry review");
    try {
      await act(async () => root.render(<ReviewWorkspace organizationId="workspace-one" />));
      if (stale) {
        await act(async () => retry()!.click());
        await act(async () => document.querySelector<HTMLButtonElement>('[role="alertdialog"] button[aria-label="Start review"]')!.click());
      }
      assert.equal(retry(), undefined);
      assert.match(document.body.textContent!, state === "merged" ? /This pull request has been merged/ : /This pull request is closed/);
      assert.doesNotMatch(document.body.textContent!, /when you’re ready to try again|The pull request changed/);
      assert.equal(requests.filter(action => action === "start").length, stale ? 1 : 0);
    } finally { await act(async () => root.unmount()); }
  });
}

test("saved and workspace reviews share chronological cards, selection and pagination", async t => {
  const document = dashboardDocument(t);
  const repo = { id: 11, full_name: "example/first", private: false };
  const row = { job: { id: "J-native", status: "queued", created_at: "2026-11-27T08:00:00Z" },
    snapshot: { repository_id: "11", head: "a".repeat(40), url: "https://github.com/example/first/pull/2", title: "Native review" } };
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const action = new URL(url, "https://example.test").searchParams.get("action");
    if (action === "repositories") return Response.json({ repositories: [repo] });
    if (action === "history") return Response.json({ reviews: [row] });
    if (action === "activity") return Response.json({ events: [] });
    throw Error("Unexpected request " + action);
  });
  const saved = { id: "saved-new", repositoryId: 11, repositoryName: repo.full_name, head: "b".repeat(40),
    number: "2", status: "completed", createdAt: "2026-11-27T09:00:00Z" };
  const source = { connected: true, repositories: [repo],
    read: async (_repo: number, page: number) => ({ entries: page === 1 ? [saved] : [{ ...saved, id: "saved-old", head: "c".repeat(40), createdAt: "2026-11-27T07:00:00Z" }], hasMore: page === 1 }),
    detail: (id: string) => <article aria-label="Saved report">{id}</article>,
  };
  const root = createRoot(document.getElementById("dashboard")!);
  try {
    await act(async () => root.render(<ReviewWorkspace organizationId="one" additionalHistory={source} />));
    const nav = document.querySelector('nav[aria-label="Review history"]')!;
    const cards = () => Array.from(nav.querySelectorAll<HTMLButtonElement>("li button"));
    assert.equal(cards().length, 2);
    assert.match(cards()[0].textContent!, /Latest.*Commit bbbbbbb.*completed/i);
    assert.equal(cards()[0].getAttribute("aria-current"), "true");
    assert.equal(document.querySelector('article[aria-label="Saved report"]')?.textContent, "saved-new");
    await act(async () => cards()[1].click());
    assert.match(document.body.textContent!, /Review queued/);
    await act(async () => Array.from(nav.querySelectorAll("button")).find(b => b.textContent === "Load more reviews")!.click());
    assert.equal(cards().length, 3);
    assert.equal(cards()[1].getAttribute("aria-current"), "true");
    await act(async () => cards()[2].click());
    assert.equal(document.querySelector('article[aria-label="Saved report"]')?.textContent, "saved-old");
  } finally { await act(async () => root.unmount()); }
});

test("a saved-only workspace recovers from a history error and selects its latest report", async t => {
  const document = dashboardDocument(t);
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => { requests.push(url); return Response.json({}, { status: 409 }); });
  let attempts = 0;
  const source = { connected: false, repositories: [{ id: 12, full_name: "example/library", private: false }],
    read: async () => {
      if (++attempts === 1) throw Error("Temporary failure");
      return { entries: [{ id: "saved", repositoryId: 12, repositoryName: "example/library", number: "4",
        head: "b".repeat(40), status: "completed", createdAt: "2026-11-27T09:00:00Z" }], hasMore: false };
    },
    detail: (id: string) => <article aria-label="Saved report">{id}</article>,
  };
  const root = createRoot(document.getElementById("dashboard")!);
  try {
    await act(async () => root.render(<ReviewWorkspace organizationId="one" additionalHistory={source} />));
    const retry = Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Retry");
    assert.ok(retry);
    await act(async () => retry.click());
    assert.equal(document.querySelector('article[aria-label="Saved report"]')?.textContent, "saved");
    assert.ok(document.querySelector<HTMLButtonElement>('[aria-label="Start a new review"]')?.disabled);
    assert.deepEqual(requests, []);
  } finally { await act(async () => root.unmount()); }
});

test("scrolling review history requests one continuation, retries failures and stops on the last page", async t => {
  const document = dashboardDocument(t);
  const requests: (string | null)[] = [];
  let onIntersection: (() => void) | undefined;
  const original = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  Object.defineProperty(globalThis, "IntersectionObserver", { configurable: true, value: class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      onIntersection = () => callback([{ isIntersecting: true }]);
    }
    observe() {}
    disconnect() {}
  } });
  const rows = Array.from({ length: 25 }, (_, i) => ({
    job: { id: "J-" + i.toString(16).padStart(32, "0"), status: "queued", created_at: new Date(Date.UTC(2026, 10, 28 - i)).toISOString() },
    snapshot: { repository_id: "11", head: "a".repeat(40), title: "PR " + i, url: "https://github.com/example/repo/pull/" + (100 - i) },
  }));
  let fail = true;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const params = new URL(url, "https://example.test").searchParams;
    switch (params.get("action")) {
      case "repositories": return Response.json({ repositories: [{ id: 11, full_name: "example/repo" }] });
      case "activity": return Response.json({ events: [] });
      case "history":
        assert.equal(params.get("paged"), "1");
        requests.push(params.get("before"));
        if (!params.has("before")) return Response.json({ reviews: rows.slice(0, 20), nextCursor: "next" });
        if (fail) { fail = false; return Response.json({ error: "Temporary failure" }, { status: 503 }); }
        return Response.json({ reviews: rows.slice(20), nextCursor: null });
      default: throw Error("Unexpected request");
    }
  });
  const root = createRoot(document.getElementById("dashboard")!);
  try {
    await act(async () => root.render(<ReviewWorkspace organizationId="one" />));
    const nav = document.querySelector('nav[aria-label="Review history"]')!;
    const cards = () => nav.querySelectorAll<HTMLButtonElement>("li button");
    assert.equal(cards().length, 20);
    assert.deepEqual(requests, [null]);
    await act(async () => cards()[4].click());
    await act(async () => { onIntersection!(); onIntersection!(); });
    assert.equal(cards().length, 20);
    assert.deepEqual(requests, [null, "next"]);
    await act(async () => Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Retry")!.click());
    assert.equal(cards().length, 25);
    assert.equal(cards()[4].getAttribute("aria-current"), "true");
    assert.deepEqual(requests, [null, "next", "next"]);
    assert.ok(!nav.textContent?.includes("Load more reviews"));
  } finally {
    await act(async () => root.unmount());
    if (original) Object.defineProperty(globalThis, "IntersectionObserver", original);
    else Reflect.deleteProperty(globalThis, "IntersectionObserver");
  }
});


test("code view displays changed lines and anchors findings on the reviewed side", async t => {
  const patch = "@@ -10,2 +20,2 @@\n context\n-old\n+new";
  assert.deepEqual(patchLines(patch).map(line => [line.left,line.right]), [[undefined,undefined],[10,20],[11,undefined],[undefined,21]]);
  const doc = dashboardDocument(t);
  const root = createRoot(doc.getElementById("dashboard")!);
  const file = {path:"src/first.ts",status:"modified",additions:1,deletions:1,patch};
  t.mock.method(globalThis,"fetch",async () => Response.json({files:[file,{...file,path:"src/other.ts",patch:null}],base:"a".repeat(40),head:"b".repeat(40),url:"https://github.com/example/repo/compare/a...b"}));
  try {
    await act(async () => root.render(<CodePanel endpoint="/api/reviews?action=code" findings={[{id:"F1",severity:"P1",title:"Check bounds",reason:"Range is unchecked.",suggestion:"Validate the range.",verification:"Test the limit.",evidence_ids:[],location:{path:file.path,start_line:21}}]} />));
    assert.match(doc.querySelector('[data-kind="add"]')?.nextElementSibling?.textContent || "",/Check bounds/);
    await act(async () => doc.querySelector<HTMLButtonElement>('button[aria-label="Next file"]')!.click());
    assert.match(doc.body.textContent!, /without a text patch/);
    assert.doesNotMatch(doc.body.textContent!, /Check bounds/);
  } finally { await act(async () => root.unmount()); }
});
