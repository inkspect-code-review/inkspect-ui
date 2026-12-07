"use client";
import { ReviewPullTitle } from "./review-pull-title";

import { ConfirmationDialog } from "./confirmation-dialog";
import { Notification } from "./notification-toast";
import { useDashboardEdition, useDashboardWidgets } from "./dashboard-edition";
import { productFetch } from "@inkspect/core/lib/api-client";
import { reportBrowserError } from "@inkspect/core/lib/diagnostics/client";

import Link from "next/link";
import { Dialog, Tabs } from "radix-ui";
import { PullRequestPanel, CodePanel } from "./review-inspection";
import { useCallback, useEffect, useRef, useState } from "react";
import type { OpenPull, ReportResponse, ReviewJob, ReviewRepository } from "@inkspect/core/lib/review-types";
import { subscribeReviews, type LiveState } from "@inkspect/core/lib/review-realtime";
import { reviewAction } from "@inkspect/core/lib/review-action";
import { newestReviews, reviewHistoryPageSize, reviewsWithLinkedJob, summarizeOpenFindings } from "@inkspect/core/lib/review-history";
import { GitPullRequest, GitMerge, GitPullRequestClosed, GitPullRequestDraft, Plus, ArrowUpRight, X } from "lucide-react";
import { ReviewActivity } from "./review-activity";
import { ReviewCostView } from "./review-cost";
import { ReviewFix } from "./review-fix";
import { ReviewReportView } from "./review-report";
import styles from "./reviews.module.css";
import { SearchableSelect } from "./ui/searchable-select";
import { subscribeFindingStatusChanges } from "@inkspect/core/lib/finding-status-events";
import { Skeleton } from "./ui/skeleton";

import { HistoryFeed, historyEntries, readHistoryPages, type AdditionalHistory, type HistoryEntry } from "./review-history-list";

export type { AdditionalHistory } from "./review-history-list";

const terminal = (status: string) => ["completed", "failed", "cancelled"].includes(status);
export function ReviewWorkspace({ organizationId, initialRepositories, additionalHistory }: { organizationId: string; initialRepositories?: ReviewRepository[]; additionalHistory?: AdditionalHistory }) {
  const { ReviewAllowance, ReviewUsage, ReviewRepositoryAction, confirmReview, historySupplement } = useDashboardWidgets();
  const edition = useDashboardEdition();
  const [repositories, setRepositories] = useState<ReviewRepository[]>(initialRepositories || []);
  const [historyRepositories, setHistoryRepositories] = useState<ReviewRepository[]>(initialRepositories || []);
  const [repository, setRepository] = useState(0);
  const [pulls, setPulls] = useState<OpenPull[]>([]);
  const [pullNumber, setPullNumber] = useState(0);
  const [page, setPage] = useState(1), [hasMore, setHasMore] = useState(false);
  const [loadedRepository, setLoadedRepository] = useState(-1);
  const [reviews, setReviews] = useState<ReviewJob[]>([]), [selectedId, setSelectedId] = useState("");
  const [additionalRows, setAdditionalRows] = useState<HistoryEntry[]>([]);
  const [historyLimit, setHistoryLimit] = useState(reviewHistoryPageSize);
  const [moreHistory, setMoreHistory] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const loadOlder = useRef<(() => void) | null>(null);
  const retryHistory = useRef<(() => void) | null>(null);
  const historyNav = useRef<HTMLElement>(null), moreButton = useRef<HTMLButtonElement>(null);
  const entries = historyEntries(reviews, additionalRows);

  const [linkedExtra, setLinkedExtra] = useState(additionalHistory?.linkedId);
  const activeId = entries.some(row => row.id === selectedId) ? selectedId : linkedExtra || entries[0]?.id;
  const visibleReviews = entries.slice(0, historyLimit);
  const pinned = entries.find(row => row.id === activeId);
  if (pinned && !visibleReviews.includes(pinned)) visibleReviews.push(pinned);
  const nativeSelected = loadedRepository === repository && reviews.some(row => row.job.id === activeId);
  const extraSelected = additionalHistory && !nativeSelected && activeId && (activeId === linkedExtra || additionalRows.some(row => row.id === activeId));
  const [report, setReport] = useState<{ jobId: string; value: ReportResponse } | null>(null);
  const [findingStatusRevision, setFindingStatusRevision] = useState(0);
  useEffect(() => subscribeFindingStatusChanges(organizationId, () => setFindingStatusRevision(value => value + 1)), [organizationId]);
  const [retryJobId, setRetryJobId] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [composerRepository, setComposerRepository] = useState(initialRepositories?.[0]?.id || 0);
  const [repositoriesReady, setRepositoriesReady] = useState(false);
  const [historyWarning, setHistoryWarning] = useState("");
  const selected = loadedRepository === repository ? reviews.find(r => r.job.id === activeId) : undefined;
  const currentRepository = historyRepositories.find(item => item.id === repository);
  const chooseRepository = !repository || !currentRepository || !!currentRepository.archived;
  const composerNeedsHistory = !!currentRepository?.archived || (!!repository && !currentRepository);
  const activeRepository = composing ? (chooseRepository ? composerRepository : repository) : Number(selected?.snapshot.repository_id) || repository;
  const nativeRepo = !repository || historyRepositories.some(repo => repo.id === repository);
  const historyOptions = [...historyRepositories, ...(additionalHistory?.repositories.filter(repo => !historyRepositories.some(item => item.id === repo.id)) ?? [])];
  const [channel, setChannel] = useState(""), [live, setLive] = useState<LiveState>("connecting");
  const [configuration, setConfiguration] = useState<{ repository: number; mode: string; activity: boolean; credentialId: string; composerJobs?: ReviewJob[] } | null>(null);
  const mode = configuration?.repository === activeRepository ? configuration.mode : "";
  const activityAvailable = !!selected;
  const refreshJobs = useRef<(() => void) | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(initialRepositories === undefined), [pullsLoading, setPullsLoading] = useState(false), [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const mutation = useRef(false), mounted = useRef(true);
  const linkInitialized = useRef(false), linkedJob = useRef<string | null>(null);
  const linkedReview = useRef<{ jobId: string; repositoryId: number } | null>(null);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const request = useCallback(async (action: string, extra: Record<string, string> = {}, body?: object, signal?: AbortSignal) => {
    const query = new URLSearchParams({ organizationId, action, repositoryId: String(repository), ...extra });
    const response = await productFetch(`/api/reviews?${query}`, { method: body ? "POST" : "GET", cache: "no-store", headers: { "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}), signal });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error || "Could not load reviews."), { status: response.status });
    return result;
  }, [organizationId, repository]);
  const scopedRequest = useCallback((action: string, extra: Record<string, string> = {}, body?: object, signal?: AbortSignal) => request(action, { ...extra, repositoryId: String(activeRepository) }, body, signal), [request, activeRepository]);
  const detailRequest = useCallback((action: string, extra: Record<string, string> = {}, body?: object, signal?: AbortSignal) => request(action, { ...extra, repositoryId: selected?.snapshot.repository_id || String(repository) }, body, signal), [request, selected?.snapshot.repository_id, repository]);
  useEffect(() => {
    const controller = new AbortController();
    const catalog = additionalHistory && !additionalHistory.connected
      ? Promise.resolve({ repositories: [], history_repositories: [], realtime_channel: "" })
      : requestCatalog(organizationId, controller.signal);
    catalog.catch(error => {
      if (!additionalHistory || controller.signal.aborted) throw error;
      setError(error.message || "Could not load repositories.");
      return { repositories: initialRepositories ?? [], realtime_channel: "" };
    }).then(value => {
      if (controller.signal.aborted) return;
      setRepositories(value.repositories);
      const historyCatalog: ReviewRepository[] = value.history_repositories ?? value.repositories;
      setHistoryRepositories(historyCatalog);
      setRepositoriesReady(true);
      setComposerRepository(current => value.repositories.some((repo: ReviewRepository) => repo.id === current) ? current : value.repositories[0]?.id || 0);
      const query = new URLSearchParams(window.location.search);
      const linkedRepository = Number(query.get("repositoryId"));
      if (!linkInitialized.current && [...historyCatalog, ...(additionalHistory?.repositories ?? [])].some(repo => repo.id === linkedRepository)) {
        setRepository(linkedRepository);
        const job = query.get("jobId") || "";
        linkedJob.current = /^J-[a-f0-9]{32}$/.test(job) ? job : null;
        linkedReview.current = linkedJob.current ? { jobId: linkedJob.current, repositoryId: linkedRepository } : null;
      } else setRepository(current => [...historyCatalog, ...(additionalHistory?.repositories ?? [])].some(repo => repo.id === current) ? current : 0);
      linkInitialized.current = true;
      setChannel(value.realtime_channel);
      if (value.unavailable_connections) setError(value.unavailable_accounts?.length ? `Some repositories from ${value.unavailable_accounts.join(", ")} couldn’t be loaded for reviews. Available repositories are shown below.` : "Some GitHub accounts couldn’t be loaded for reviews. Available repositories are shown below.");
    }).catch((error) => { reportBrowserError("browser.review.workspace", error); if (!controller.signal.aborted) setError(error.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [organizationId, refresh, initialRepositories, additionalHistory]);
  useEffect(() => {
    if (!composing || !activeRepository) return;
    const controller = new AbortController();
    // Loading state also disables starting a snapshot from the previous page.
    Promise.resolve().then(() => { if (!controller.signal.aborted) { setPullsLoading(true); setPulls([]); setPullNumber(0); } });
    scopedRequest("pulls", { page: String(page) }, undefined, controller.signal).then((value) => { if (controller.signal.aborted) return; setPulls(value.pulls); setHasMore(value.has_more); setPullNumber(value.pulls.find((p: OpenPull) => !p.draft)?.number || 0); }).catch((error) => { reportBrowserError("browser.review.workspace", error); if (!controller.signal.aborted) setError(error.message); }).finally(() => { if (!controller.signal.aborted) setPullsLoading(false); });
    return () => controller.abort();
  }, [composing, activeRepository, page, scopedRequest, refresh]);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!composing || !activeRepository) return;
    const controller = new AbortController();
    Promise.all([
      scopedRequest("configuration", {}, undefined, controller.signal),
      scopedRequest("jobs", {}, undefined, controller.signal),
    ]).then(([value, history]) => {
      if (!controller.signal.aborted) { setConfiguration({ repository: activeRepository, mode: value.execution_mode, activity: value.activity_available === true, credentialId: value.byok_credential_id || "", composerJobs: history?.reviews }); }
    }).catch(error => { reportBrowserError("browser.review.configuration", error); if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [composing, activeRepository, scopedRequest, refresh]);
 const [activityRevision,setActivityRevision]=useState(0);
  useEffect(() => {
    if (!channel) return;
    let debounce: ReturnType<typeof setTimeout>;
    const dispose = subscribeReviews({ channel, organizationId, onState: setLive, onMessage: () => {}, onActivity: () => setActivityRevision((v)=>v+1), onRefresh: () => { clearTimeout(debounce); debounce = setTimeout(() => setRevision((v) => v + 1), 400); } });
    return () => { clearTimeout(debounce); dispose(); };
  }, [channel, organizationId]);
  useEffect(() => {
    if (!repositoriesReady) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;
    let busy = false, queued = false, limit = reviewHistoryPageSize;
    let unavailable = 0;
    let headIds = new Set<string>();
    const native = new HistoryFeed<ReviewJob, string>(row => row.job.id, async before => {
      if (additionalHistory && (!additionalHistory.connected || !nativeRepo)) return { rows: [], next: null };
      const value = await request("history", { paged: "1", ...(before ? { before } : {}) }, undefined, signal);
      unavailable = value.unavailable_repositories || 0;
      if (!before) headIds = new Set(value.reviews.map((row: ReviewJob) => row.job.id));
      return { rows: value.reviews, next: value.nextCursor ?? null };
    });
    let savedPageCount = 1;
    const saved = new HistoryFeed<HistoryEntry, number>(row => row.id, async cursor => {
      if (!additionalHistory) return { rows: [], next: null };
      if (cursor === null) {
        const { pages, hasMore } = await readHistoryPages(additionalHistory.read, repository, savedPageCount, signal);
        savedPageCount = pages.length;
        return { rows: pages.flat(), next: hasMore ? savedPageCount + 1 : null };
      }
      const value = await additionalHistory.read(repository, cursor, signal);
      savedPageCount = cursor;
      return { rows: value.entries, next: value.hasMore ? cursor + 1 : null };
    });
    async function load(older = false) {
      if (signal.aborted) return;
      if (busy) { if (!older) queued = true; return; }
      busy = true;
      clearTimeout(timer);
      setLoadingHistory(true);
      const target = older ? limit + reviewHistoryPageSize : limit;
      try {
        const results = await Promise.allSettled([native.load(older, target), saved.load(older, target, true)]);
        if (signal.aborted) return;
        const failure = results.find(result => result.status === "rejected");
        if (failure?.status === "rejected") {
          setHistoryError(failure.reason instanceof Error ? failure.reason.message : "Could not load reviews.");
        } else {
          setHistoryError("");
          limit = target;
        }
        retryHistory.current = () => { void load(older); };
        const linked = linkedReview.current && linkedReview.current.jobId !== additionalHistory?.linkedId && (!repository || repository === linkedReview.current.repositoryId) ? linkedReview.current : null;
        const rows = linked && !older && !headIds.has(linked.jobId) ? native.rows.filter(row => row.job.id !== linked.jobId) : native.rows;
        const sorted = await reviewsWithLinkedJob(rows, linked, async () => {
          const fresh = await request("job", { history: "1", jobId: linked!.jobId, repositoryId: String(linked!.repositoryId) }, undefined, signal);
          native.rows = native.rows.map(row => row.job.id === fresh.job.id ? fresh : row);
          return fresh;
        }).catch(error => {
          if (!signal.aborted) setHistoryError(error.message || "Could not load the linked review.");
          return newestReviews(native.rows);
        });
        if (signal.aborted) return;
        setReviews(sorted);
        setAdditionalRows(saved.rows);
        setLoadedRepository(repository);
        setHistoryLimit(limit);
        setMoreHistory(native.next !== null || saved.next !== null || historyEntries(native.rows, saved.rows).length > limit);
        setHistoryWarning(unavailable ? `${unavailable} repositories could not be loaded. Showing available reviews.` : "");
        if (linkedJob.current && (sorted.some(row => row.job.id === linkedJob.current) || saved.rows.some(row => row.id === linkedJob.current) || linkedJob.current === additionalHistory?.linkedId)) {
          setSelectedId(linkedJob.current);
          linkedJob.current = null;
        }
      } catch (error) {
        if (!signal.aborted) {
          setHistoryError(error instanceof Error ? error.message : "Could not load reviews.");
          setLoadedRepository(repository);
        }
      } finally {
        busy = false;
        if (!signal.aborted) {
          setLoadingHistory(false);
          timer = setTimeout(() => void load(), queued ? 1000 : 30_000);
          queued = false;
        }
      }
    }
    refreshJobs.current = () => void load();
    loadOlder.current = () => void load(true);
    retryHistory.current = refreshJobs.current;
    void load();
    return () => { controller.abort(); clearTimeout(timer); refreshJobs.current = null; loadOlder.current = null; retryHistory.current = null; };
  }, [request, repository, repositoriesReady, additionalHistory, nativeRepo]);
  useEffect(() => { refreshJobs.current?.(); }, [revision, findingStatusRevision]);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve().then(() => { if (!controller.signal.aborted) setReport(current => current?.jobId === selected?.job.id ? current : null); });
    if (selected?.job.status === "completed") detailRequest("report", { jobId: selected.job.id }, undefined, controller.signal).then(value => { if (!controller.signal.aborted) setReport({ jobId: selected.job.id, value }); }).catch((error) => { reportBrowserError("browser.review.workspace", error); if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [selected?.job.id, selected?.job.status, detailRequest, findingStatusRevision, revision]);
  const [confirming,setConfirming] = useState(false);
  const confirmation = confirmReview?.(activeRepository);
  const pull = pulls.find((p) => p.number === pullNumber);
  // The composer leaves model selection to the server. Saved jobs contain the resolved model.
  const action = reviewAction(configuration?.composerJobs ?? reviews, pull, activeRepository, undefined, confirmation ? "" : configuration?.credentialId || "");
  const repeatOf = confirmation && action.kind === "view" && (configuration?.composerJobs ?? reviews).some(r=>r.job.id===action.jobId && r.job.status==="completed") ? action.jobId : undefined;
  const historyReady = loadedRepository === repository && configuration?.repository === activeRepository && activeRepository > 0;
  async function start(confirmed = false) {
    if (!pull || pull.draft || mutation.current || pullsLoading || !historyReady) return;
    if (action.kind === "view" && !repeatOf) { const existing = configuration?.composerJobs?.find(row => row.job.id === action.jobId);
      if (existing) {
        linkedReview.current = { jobId: action.jobId, repositoryId: activeRepository };
        setReviews(rows => newestReviews([existing, ...rows.filter(row => row.job.id !== action.jobId)]));
      }
      if (composerNeedsHistory) setRepository(activeRepository);
      setSelectedId(action.jobId); setComposing(false); return; }
    if (confirmation && !confirmed) { setConfirming(true); return; }
    await submitReview(activeRepository, pull, action.kind === "retry" ? action.jobId : undefined, confirmed, repeatOf);
    setConfirming(false);
  }
  async function submitReview(repositoryId: number, snapshot: Pick<OpenPull, "number" | "base_tip" | "head">, retryOf?: string, confirmed = false, repeat?:string) {
    if (mutation.current) return;
    mutation.current = true; setPending(true); setError("");
    try {
      const value: ReviewJob = await request("start", { repositoryId: String(repositoryId), ...(confirmed ? { confirmHead:snapshot.head, ...(repeat ? {repeatOf:repeat} : {}) } : {}) }, { number: snapshot.number, base_tip: snapshot.base_tip, head: snapshot.head, ...(retryOf ? { retry_of: retryOf } : {}) });
      if (mounted.current) { if (composerNeedsHistory) setRepository(repositoryId); setReviews((rows) => newestReviews([value, ...rows.filter((r) => r.job.id !== value.job.id)])); setSelectedId(value.job.id); setComposing(false); setRevision((v) => v + 1); }
    } catch (error) {
      // The PR may have closed after history loaded. Refresh its state on a retry conflict.
      if (retryOf && error instanceof Error && "status" in error && error.status === 409 && mounted.current) {
        const pull = await request("pull-request", { repositoryId: String(repositoryId), jobId: retryOf }).catch(() => null);
        if (!mounted.current) return;
        if (pull?.state === "closed" || pull?.state === "merged") {
          setReviews(rows => rows.map(row => row.job.id === retryOf ? { ...row, pull_state: pull.state } : row));
          return;
        }
      }
      reportBrowserError("browser.review.workspace", error);
      if (mounted.current) setError((error as Error).message);
    }
    finally { mutation.current = false; if (mounted.current) setPending(false); }
  }
  async function cancel() {
    if (!selected || mutation.current) return;
    mutation.current = true; setPending(true);
    try { await detailRequest("cancel", { jobId: selected.job.id }, {}); if (mounted.current) setRevision((v) => v + 1); }
    catch (error) { reportBrowserError("browser.review.workspace", error); if (mounted.current) setError((error as Error).message); }
    finally { mutation.current = false; if (mounted.current) setPending(false); }
  }
  const selectedRepositoryConnected = !!selected && repositories.some(repo => String(repo.id) === selected.snapshot.repository_id);
  const inspectionQuery = selectedRepositoryConnected && selected ? new URLSearchParams({ organizationId, repositoryId: selected.snapshot.repository_id, jobId: selected.job.id }) : null;
  const inspection = inspectionQuery ? { pull: `/api/reviews?${inspectionQuery}&action=pull-request`, code: `/api/reviews?${inspectionQuery}&action=code` } : undefined;
  const composerTrigger = useRef<HTMLButtonElement | null>(null);
  const openComposer = (event: React.MouseEvent<HTMLButtonElement>) => {
    composerTrigger.current = event.currentTarget;
    setComposing(true);
  };
  const reviewLatest = async (jobId: string) => {
    if (!selected || mutation.current) return;
    mutation.current = true; setPending(true);
    try {
      const value: ReviewJob = await detailRequest("job", { jobId });
      if (!mounted.current) return;
      if (value.snapshot.repository_id !== selected.snapshot.repository_id || value.snapshot.url !== selected.snapshot.url) throw new Error("The latest review does not belong to this PR.");
      linkedReview.current = { jobId, repositoryId: Number(value.snapshot.repository_id) };
      setReviews(rows => newestReviews([value, ...rows.filter(row => row.job.id !== jobId)]));
      setSelectedId(jobId); setComposing(false);
    } catch (failure) { if (mounted.current) setError(failure instanceof Error ? failure.message : "Could not open the latest review."); }
    finally { mutation.current = false; if (mounted.current) setPending(false); }
  };
  const selectedPullNumber = Number(selected?.snapshot.url.match(/\/pull\/([1-9]\d*)\/?$/)?.[1]);
  const selectedPull = selected && pulls.find(item => item.url === selected.snapshot.url);
  const closedPullMessage = selected?.pull_state === "merged" ? "This pull request has been merged."
    : selected?.pull_state === "closed" ? "This pull request is closed." : undefined;
  const savedTitle = selected?.snapshot.title || selectedPull?.title;
  const pausedAhead = selected?.job.status === "queued" && reviews.find(row =>
    row.snapshot.repository_id === selected.snapshot.repository_id && row.job.status === "paused");
  const runDetails = selected ? <div className={styles.runDetails}>
    <details className={styles.disclosure} open><summary>Run details</summary><dl className={styles.metadata}><div><dt>Review ID</dt><dd>{selected.job.id}</dd></div><div><dt>Commit</dt><dd>{selected.snapshot.head}</dd></div>{selected.job.error_code && <div><dt>Error code</dt><dd>{selected.job.error_code}</dd></div>}</dl></details>
    {activityAvailable && <details key={selected.job.id} className={styles.disclosure} open><summary>Review activity</summary><ReviewActivity key={selected.job.id} jobId={selected.job.id} revision={revision + activityRevision} status={selected.job.status} request={detailRequest} /></details>}
    {terminal(selected.job.status) && (ReviewUsage
      ? <ReviewUsage key={`${organizationId}:${selected.job.id}`} organizationId={organizationId} jobId={selected.job.id} />
      : <ReviewCostView cost={selected.billing_usage?.provider_cost} />)}
  </div> : null;
  const actionRepository = ReviewRepositoryAction && repositories.find(repo => repo.id === (repository || Number(selected?.snapshot.repository_id)));
  const detailLoading = loading || !repositoriesReady || loadedRepository !== repository;
  useEffect(() => {
    if (detailLoading || loadingHistory || historyError || !moreHistory || !moreButton.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) loadOlder.current?.();
    }, { root: historyNav.current, rootMargin: "0px 0px 120px" });
    observer.observe(moreButton.current);
    return () => observer.disconnect();
  }, [detailLoading, loadingHistory, historyError, moreHistory, historyLimit]);
  return <section className={styles.workspace} aria-label="Reviews workspace">
    <aside className={styles.listPane} aria-label="Repositories and reviews">
      <div className={styles.listHeading}><h1>Reviews</h1><button className={styles.iconButton} aria-label="Start a new review" title="Start a new review" disabled={detailLoading || !repositories.length || pending} aria-haspopup="dialog" onClick={openComposer}><Plus size={17} /></button></div>
      <div className={styles.repositoryPicker}>
        <label htmlFor="review-repository">Repository</label>
        <SearchableSelect wide id="review-repository" label="Repository" value={String(repository)} disabled={loading || pending}
          placeholder={loading ? "Loading repositories…" : "Choose a repository"} searchPlaceholder="Search repositories…" emptyMessage="No matching repositories."
          options={[{ value: "0", label: "All repositories" }, ...historyOptions.map(repo => ({ value: String(repo.id), label: `${repo.full_name}${repo.archived ? " (Disconnected)" : ""}` }))]}
          onValueChange={value => { if (Number(value) === repository) return; setRepository(Number(value)); setLinkedExtra(undefined); setHistoryLimit(reviewHistoryPageSize); setMoreHistory(false); setHistoryError(""); setAdditionalRows([]); linkedReview.current = null; linkedJob.current = null; if (historyNav.current) historyNav.current.scrollTop = 0; setPage(1); setPulls([]); setPullNumber(0); setHasMore(false); setSelectedId(""); setLoadedRepository(-1); setReviews([]); setReport(null); setComposing(false); setError(""); }} />
      </div>
      <div className={styles.historyHeading}><h2>Review history</h2><span>Newest first</span></div>
      <Notification tone="info" message={historyError || historyWarning} action={historyError ? { label: "Retry", onClick: () => retryHistory.current?.() } : undefined} />
      <nav ref={historyNav} className={styles.history} aria-label="Review history" aria-busy={detailLoading || loadingHistory}>
        {detailLoading ? <p>Loading reviews…</p> : !visibleReviews.length ? <p>{historyError ? "Review history is unavailable." : historySupplement ? "No workspace reviews yet." : "No reviews yet. Start with an open pull request."}</p> : <ol>{visibleReviews.map((row, index) => {
          const summary = row.summary;
          const Icon = row.pullState === "merged" ? GitMerge : row.pullState === "closed" ? GitPullRequestClosed : row.pullState === "draft" ? GitPullRequestDraft : GitPullRequest;
          return <li key={row.id}>
          <button aria-current={row.id === activeId ? "true" : undefined} data-findings-tone={summary?.open ? summary.urgent ? "danger" : "warning" : undefined} onClick={() => { linkedJob.current = null; setSelectedId(row.id); linkedReview.current = reviews.some(review => review.job.id === row.id) ? { jobId: row.id, repositoryId: row.repositoryId } : null; setLinkedExtra(undefined); setComposing(false); }}>
            <span className={styles.historyTitle}><span className={styles.pullIcon} data-state={row.pullState} role="img" aria-label={row.pullState ? `Pull request ${row.pullState}` : "Pull request"} title={row.pullState}><Icon size={15} /></span><strong>PR #{row.number}</strong>{row.pullState === "merged" && <span className={styles.mergedLabel}>Merged</span>}{index === 0 && <small>Latest</small>}</span>
            <span className={styles.historySubtitle}>{!repository && <span className={styles.historyRepository}>{row.repositoryName || historyOptions.find(repo => repo.id === row.repositoryId)?.full_name || "Repository"}</span>}{pulls.find(item => item.number === Number(row.number) && row.repositoryId === activeRepository)?.title || `Commit ${row.head.slice(0, 7)}`}</span>
            <span className={styles.historyMeta}><span className={styles.status} data-status={row.status}>{row.status.replaceAll("_", " ")}</span><time dateTime={row.createdAt} title={new Date(row.createdAt).toLocaleString()}>{new Date(row.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })} {new Date(row.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}</time></span>
            {!!summary?.open && <span className={styles.historyFindings}>{summary.open} open {summary.open === 1 ? "finding" : "findings"}</span>}
          </button>
        </li>; })}</ol>}
        {!detailLoading && moreHistory && <button ref={moreButton} disabled={loadingHistory} onClick={() => loadOlder.current?.()}>{loadingHistory ? "Loading reviews…" : "Load more reviews"}</button>}
        {historySupplement?.(repository)}
      </nav>
      <footer className={styles.sidebarFooter}><span className={styles.live} data-live={live === "live"} role="status">{live === "live" ? "Live updates" : "Checking for updates"}</span><Link href="/dashboard?view=repositories">Manage repositories <ArrowUpRight size={13} /></Link></footer>
    </aside>
    <div className={styles.detailPane}>
      <header className={styles.workspaceHeader}><div className={styles.headerRepository}><span>{actionRepository?.full_name || historyOptions.find(item => item.id === repository)?.full_name || "All repositories"}</span>
        {ReviewRepositoryAction && actionRepository && <ReviewRepositoryAction key={actionRepository.id} repositoryId={actionRepository.id} repositoryName={actionRepository.full_name} />}
      </div>{!detailLoading && <button aria-haspopup="dialog" onClick={openComposer} disabled={!repositories.length || pending}><Plus size={14} />New review</button>}</header>
      <Notification tone="error" message={error} action={{ label: "Retry loading reviews", onClick: () => { setError(""); setRefresh(v => v + 1); setRevision(v => v + 1); } }} />
      {detailLoading && (!linkedExtra || (additionalHistory?.connected && (!repositoriesReady || loadedRepository !== repository))) ? !error && <ReviewSkeleton /> : <>
      <Dialog.Root open={composing} onOpenChange={open => { if (!pending) setComposing(open); }}>
        <Dialog.Portal><Dialog.Overlay className={styles.composerOverlay} />
        <Dialog.Content id="review-composer" className={styles.composer} aria-busy={pending} onCloseAutoFocus={event => {
          if (composerTrigger.current?.isConnected) { event.preventDefault(); composerTrigger.current.focus(); }
        }}>
        <div className={styles.toolbar}><div><Dialog.Title>Start a review</Dialog.Title><Dialog.Description>Choose a repository and an open pull request.</Dialog.Description></div><Dialog.Close className={styles.iconButton} aria-label="Close new review" disabled={pending}><X size={16} /></Dialog.Close></div>
        {chooseRepository && <div className={styles.composerRepository}><label htmlFor="new-review-repository">Repository for this review</label><SearchableSelect id="new-review-repository" label="Repository for this review" placeholder="Choose a repository" searchPlaceholder="Search repositories…" emptyMessage="No matching repositories." value={String(composerRepository)} disabled={pending} options={repositories.map(repo => ({ value: String(repo.id), label: repo.full_name }))} onValueChange={value => { setComposerRepository(Number(value)); setPage(1); setPulls([]); setPullNumber(0); }} /></div>}
        <div className={styles.selection} aria-busy={pullsLoading}>
          <div className={styles.selectionField}><label htmlFor="review-pull-request">Open pull request</label>
            <SearchableSelect id="review-pull-request" label="Open pull request" value={String(pullNumber)} disabled={!activeRepository || pending || pullsLoading}
              placeholder={pullsLoading ? "Loading pull requests…" : pulls.length ? "Choose a pull request" : "No open pull requests"}
              searchPlaceholder="Search by PR number or title…" emptyMessage={pulls.length ? "No matching pull requests on this page." : "No open pull requests on this page."}
              options={pulls.map(item => ({ value: String(item.number), label: `#${item.number} ${item.title}${item.draft ? " (draft)" : ""}`, disabled: item.draft }))}
              footer={(page > 1 || hasMore) ? `Searching page ${page}. Use the page controls to see other pull requests.` : undefined}
              onValueChange={value => setPullNumber(Number(value))} />
          </div>
          <button className={styles.primary} onClick={() => void start()} disabled={!pull || pull.draft || pending || pullsLoading || !historyReady}>{pending ? "Please wait…" : !historyReady ? "Loading reviews…" : confirmation && (action.kind !== "view" || repeatOf) ? confirmation.label : action.label}</button>
        </div>
        {pull && confirmation && <ConfirmationDialog open={confirming} onOpenChange={setConfirming} title={confirmation.label}
          description={`${confirmation.workspace} · ${repositories.find(r=>r.id===activeRepository)?.full_name} #${pull.number} · ${pull.head.slice(0,7)}. This authorization applies to this review only.`}
          confirmLabel={confirmation.label} busy={pending} onConfirm={()=>void start(true)} />}
        {pull && <div className={styles.snapshot}><a href={pull.url} target="_blank" rel="noreferrer">View #{pull.number} on GitHub</a><span>Base <code title={pull.base_tip}>{pull.base_tip.slice(0, 7)}</code> → Head <code title={pull.head}>{pull.head.slice(0, 7)}</code></span></div>}
        {(page > 1 || hasMore) && <div className={styles.pagination}><button disabled={page === 1 || pullsLoading} onClick={() => setPage(v => v - 1)}>Previous PRs</button><span>Page {page}</span><button disabled={!hasMore || pullsLoading} onClick={() => setPage(v => v + 1)}>More PRs</button></div>}
        {composing && ReviewAllowance && <ReviewAllowance key={`${organizationId}:${repository}:${revision}`} organizationId={organizationId} />}
      {mode === "codex-development" && <p className={styles.notice}>Local Codex development mode. Live token caps and monetary cost are not enforced or measured.</p>}
        </Dialog.Content></Dialog.Portal>
      </Dialog.Root>
      <div className={styles.detail}>
        {extraSelected && activeId ? additionalHistory.detail(activeId, repository, pinned?.pullState) : !selected ? <div className={styles.empty}><GitPullRequest size={28} /><h2>Your next review starts here</h2><p>{repositories.length ? "Choose a review from the sidebar, or review an open pull request." : "Connect a repository to start reviewing pull requests."}</p>{repositories.length ? <button className={styles.primary} aria-haspopup="dialog" onClick={openComposer}>Start a review</button> : <Link href="/dashboard?view=integrations">Connect GitHub</Link>}</div> : <>
          <header className={styles.jobHeading}><div><div className={styles.jobTitle}><h2><ReviewPullTitle title={savedTitle} organizationId={selectedRepositoryConnected ? organizationId : undefined} repositoryId={selected.snapshot.repository_id} number={selected.snapshot.url.match(/\/pull\/([1-9]\d*)$/)?.[1]} fallback={`Pull request #${selected.snapshot.url.split("/").at(-1)}`} /></h2><span className={styles.status} data-status={selected.job.status}>{selected.job.status.replaceAll("_", " ")}</span></div><div className={styles.jobMeta}><a href={selected.snapshot.url} target="_blank" rel="noreferrer">PR #{selected.snapshot.url.split("/").at(-1)} <ArrowUpRight size={12} /></a><time dateTime={selected.job.created_at}>{new Date(selected.job.created_at).toLocaleString()}</time><code title={selected.snapshot.head}>{selected.snapshot.head.slice(0, 7)}</code></div></div>{!terminal(selected.job.status) && <button disabled={pending || selected.job.cancel_requested} onClick={cancel}>{selected.job.cancel_requested ? "Cancelling…" : "Cancel review"}</button>}</header>
          {!selectedRepositoryConnected && <p className={styles.notice}>This repository is no longer connected. Your saved review is available to read.</p>}
          {selected.job.status === "completed" ? report?.jobId === selected.job.id ? <ReviewReportView pullState={selected.pull_state} key={selected.job.id} organizationId={organizationId} inspection={inspection} value={report.value} details={runDetails} fix={selectedRepositoryConnected ? <ReviewFix key={selected.job.id} openFindingCount={selected.finding_summary?.open ?? summarizeOpenFindings(report.value.report.findings, report.value.finding_statuses).open} jobId={selected.job.id} pullUrl={selected.snapshot.url} request={detailRequest} onReviewLatest={reviewLatest} /> : undefined} /> : <ReviewSkeleton heading={false} /> : <div className={styles.runState}><h3>{selected.job.status === "failed" ? "Review could not finish" : selected.job.status === "cancelled" ? "Review cancelled" : selected.job.status === "paused" ? "Review paused" : selected.job.status === "running" ? "Review in progress" : "Review queued"}</h3><p>{selected.job.status === "paused" ? edition.reviewPausedMessage : pausedAhead ? `Waiting for the paused review of PR #${pausedAhead.snapshot.url.split("/").at(-1)} to resume.` : selected.job.status === "queued" ? "Waiting for a review worker to start." : terminal(selected.job.status) ? (closedPullMessage ?? "Start a new review of this pull request when you’re ready to try again.") : "You can leave this page. The review continues in the background."}</p><Notification tone="error" message={selected.error_message} notificationKey={selected.job.id} />
            {terminal(selected.job.status) && !closedPullMessage && selectedRepositoryConnected && Number.isSafeInteger(selectedPullNumber) && (
              <ConfirmationDialog key={selected.job.id} open={retryJobId === selected.job.id} onOpenChange={open => setRetryJobId(open ? selected.job.id : null)}
                title={`Retry review for PR #${selectedPullNumber}?`} confirmLabel="Start review" busy={pending}
                description={`${confirmReview?.(Number(selected.snapshot.repository_id))?.label || "Start a new review"} for PR #${selectedPullNumber} at commit ${selected.snapshot.head.slice(0, 7)}.`}
                trigger={<button type="button" disabled={pending}>Retry review</button>}
                onConfirm={async () => {
                  if (retryJobId !== selected.job.id || mutation.current) return;
                  await submitReview(Number(selected.snapshot.repository_id), { number: selectedPullNumber, base_tip: selected.snapshot.base_tip, head: selected.snapshot.head }, selected.job.id, !!confirmReview?.(Number(selected.snapshot.repository_id)));
                  if (mounted.current) setRetryJobId(null);
                }} />
            )}</div>}
          {selected.job.status !== "completed" && (inspection ? <Tabs.Root key={selected.job.id} defaultValue="details">
            <Tabs.List aria-label="Review sections" className={styles.reportTabs}>
              <Tabs.Trigger className={styles.reportTab} value="details">Details</Tabs.Trigger>
              <Tabs.Trigger className={styles.reportTab} value="pull">Pull request</Tabs.Trigger>
              <Tabs.Trigger className={styles.reportTab} value="code">Code</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="details">{runDetails}</Tabs.Content>
            <Tabs.Content data-wide-panel="" className={styles.tabPanel} value="pull"><PullRequestPanel endpoint={inspection.pull} /></Tabs.Content>
            <Tabs.Content data-wide-panel="" className={styles.tabPanel} value="code"><CodePanel endpoint={inspection.code} findings={[]} /></Tabs.Content>
          </Tabs.Root> : runDetails)}
        </>}
      </div>
      </>}
    </div>
  </section>;
}

function ReviewSkeleton({ heading = true }: { heading?: boolean }) {
  return <div className={styles.reviewSkeleton} role="status" aria-label="Loading review details" aria-busy="true">
    <div aria-hidden="true">
      {heading && <div className={styles.skeletonHeading}><Skeleton className={styles.skeletonTitle} /><Skeleton className={styles.skeletonMeta} /></div>}
      <div className={styles.skeletonSection}><Skeleton className={styles.skeletonLabel} /><Skeleton /><Skeleton /><Skeleton className={styles.skeletonShort} /></div>
      <div className={styles.scoreGrid}>{[0, 1].map(index => <div key={index} className={styles.skeletonScore}><Skeleton className={styles.skeletonLabel} /><Skeleton /><Skeleton className={styles.skeletonShort} /></div>)}</div>
      <div className={styles.skeletonSection}><Skeleton className={styles.skeletonLabel} />{[0, 1].map(index => <div key={index} className={styles.skeletonFinding}><Skeleton className={styles.skeletonShort} /><Skeleton /><Skeleton /></div>)}</div>
    </div>
  </div>;
}

async function requestCatalog(organizationId: string, signal: AbortSignal) {
  const params = new URLSearchParams({ organizationId, action: "repositories" });
  const response = await productFetch(`/api/reviews?${params}`, { cache: "no-store", signal });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "Could not load repositories.");
  return value;
}
