import type { ReactNode } from "react";
import type { ReviewJob, ReviewRepository } from "@inkspect/core/lib/review-types";

export type HistoryEntry = {
  pullState?: ReviewJob["pull_state"];
  id: string; repositoryId: number; repositoryName?: string; number: string; head: string;
  createdAt: string; status: string; summary?: ReviewJob["finding_summary"];
};
export type AdditionalHistory = {
  connected: boolean;
  repositories: ReviewRepository[];
  linkedId?: string;
  read(repository: number, page: number, signal: AbortSignal): Promise<{ entries: HistoryEntry[]; hasMore: boolean }>;
  detail(id: string, repository: number, pullState?: ReviewJob["pull_state"]): ReactNode;
};

export function historyEntries(jobs: ReviewJob[], additional: HistoryEntry[]) {
  const entries: HistoryEntry[] = jobs.map(({ job, snapshot, finding_summary, pull_state }) => ({
    pullState: pull_state, id: job.id, repositoryId: Number(snapshot.repository_id), number: snapshot.url.split("/").at(-1) || "",
    createdAt: job.created_at, head: snapshot.head, status: job.status, summary: finding_summary,
  }));
  const byId = new Map([...additional, ...entries].map(entry => [entry.id, entry]));
  const time = (entry: HistoryEntry) => {
    const value = Date.parse(entry.createdAt);
    return Number.isFinite(value) ? value : -Infinity;
  };
  return [...byId.values()].sort((a, b) => time(b) - time(a) || b.id.localeCompare(a.id));
}

// Refresh the loaded window together so insertions on page one do not drop boundary rows.
export async function readHistoryPages(read: AdditionalHistory["read"], repository: number, count: number, signal: AbortSignal) {
  const pages: HistoryEntry[][] = [];
  let hasMore = true;
  for (let number = 1; number <= count && hasMore; number++) {
    signal.throwIfAborted();
    const result = await read(repository, number, signal);
    pages.push(result.entries);
    hasMore = result.hasMore;
  }
  return { pages, hasMore };
}

type Page<T, Cursor> = { rows: T[]; next: Cursor | null };

// Keep each source's continuation independent when merging workspace and saved reviews.
export class HistoryFeed<T, Cursor> {
  rows: T[] = [];
  next: Cursor | null = null;
  private expanded = false;

  constructor(private id: (row: T) => string, private read: (cursor: Cursor | null) => Promise<Page<T, Cursor>>) {}

  async load(older: boolean, target: number, refreshEntireWindow = false) {
    if (older && (this.next === null || this.rows.length >= target)) return;
    const page = await this.read(older ? this.next : null);
    const previousIds = new Set(this.rows.map(this.id));
    const overlaps = page.rows.some(row => previousIds.has(this.id(row)));
    if (older || (!refreshEntireWindow && this.expanded && overlaps && page.next !== null)) {
      const updates = new Map(this.rows.map(row => [this.id(row), row]));
      for (const row of page.rows) updates.set(this.id(row), row);
      this.rows = [...updates.values()];
      if (older) { this.next = page.next; this.expanded = true; }
    } else {
      this.rows = page.rows;
      this.next = page.next;
      this.expanded = false;
    }
  }
}
