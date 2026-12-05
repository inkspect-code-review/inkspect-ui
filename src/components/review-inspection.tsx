"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { ArrowUpRight, ChevronLeft, ChevronRight, FileCode2, FileJson, FileText, FileImage, Database, Palette, Folder, GitMerge, GitPullRequest, GitPullRequestClosed, GitPullRequestDraft, Search } from "lucide-react";
import { productFetch } from "@inkspect/core/lib/api-client";
import type { CodePreview, PullPreview, ReviewFile } from "@inkspect/core/lib/review-pull";
import type { SavedReport } from "./review-report";
import { ChatMarkdown } from "./chat-markdown";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import markdown from "./markdown.module.css";
import styles from "./review-inspection.module.css";

type Findings = SavedReport["findings"];
export type InspectionEndpoints = { pull: string; code: string };

function usePreview<T>(endpoint: string, refresh = false) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      const response = await productFetch(endpoint, { signal: controller.signal, cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "GitHub data is temporarily unavailable.");
      if (!controller.signal.aborted) setValue(data);
    }
    void read().catch(error => { if (!controller.signal.aborted) setError(error.message); });
    const timer = refresh ? window.setInterval(() => { if (document.visibilityState === "visible") retry(n => n + 1); }, 60_000) : undefined;
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [endpoint, attempt, refresh]);
  return { value, message: error ? <p role="alert">{error} <button onClick={() => { setError(""); retry(n => n + 1); }}>Retry</button></p>
    : <p className={styles.loading} role="status">Loading from GitHub…</p> };
}

export function PullRequestPanel({ endpoint }: { endpoint: string }) {
  const { value: pr, message } = usePreview<PullPreview>(endpoint, true);
  return pr ? <PullConversation pr={pr} /> : message;
}

const pullIcons = { open: GitPullRequest, merged: GitMerge, closed: GitPullRequestClosed, draft: GitPullRequestDraft };

function ConversationCard({ author, body, description, authorBadge, date, href, location, resolved }: {
  author: string; body: string; description?: boolean; authorBadge: boolean; date?: string; href: string; location?: string; resolved?: boolean;
}) {
  const stamp = date ? new Date(date) : undefined;
  const displayDate = stamp && Number.isFinite(stamp.getTime()) ? stamp : undefined;
  const isInkspectBot = author.toLowerCase() === "inkspectsi[bot]";
  const content = <div className={styles.messageBody}>{body.trim()
        ? <ChatMarkdown className={markdown.content} content={body} />
        : <em>{description ? "No description provided." : "No comment text."}</em>}</div>;
  return <li className={styles.timelineItem}>
    <Avatar className={styles.avatar} aria-hidden="true">
      {isInkspectBot ? (
        <Image className={styles.botAvatar} src="/brand/inkspect-symbol-white.svg" alt="" width={36} height={36} />
      ) : <>
        {author !== "GitHub" && <AvatarImage alt="" referrerPolicy="no-referrer" src={`https://avatars.githubusercontent.com/${encodeURIComponent(author)}?size=80`} />}
        <AvatarFallback>{author.slice(0, 2).toUpperCase()}</AvatarFallback>
      </>}
    </Avatar>
    <article className={styles.messageCard} aria-label={description ? "Pull request description" : `Comment by ${author}`}>
      <header className={styles.messageHeader}>
        <strong>{author}</strong><span>{description ? "opened this pull request" : "commented"}</span>
        {location && <a href={href}><code>{location}</code></a>}
        {displayDate && <a href={href}><time dateTime={date} title={displayDate.toLocaleString()}>{displayDate.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</time></a>}
        {authorBadge && <span className={styles.authorBadge}>Author</span>}
      </header>
      {resolved ? <details className={styles.resolvedComment}>
        <summary>Resolved on GitHub</summary>{content}
      </details> : content}
    </article>
  </li>;
}

export function PullConversation({ pr }: { pr: PullPreview }) {
  const StateIcon = pr.state && pullIcons[pr.state];
  const number = pr.url.match(/\/pull\/(\d+)$/)?.[1];
  const comments = [
    ...(pr.comments ?? []).map(c => ({ ...c, anchor: `issuecomment-${c.id}`, location: undefined, resolved: undefined })),
    ...(pr.inlineComments ?? []).map(c => ({
      ...c, anchor: `discussion_r${c.id}`, location: c.line == null ? c.path : `${c.path}:${c.line}`,
    })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return <section className={styles.pull} aria-label="Pull request">
    <header className={styles.pullHeader}>
      <div className={styles.heading}><h3>{pr.title} {number && <span>#{number}</span>}</h3>
        <a href={pr.url}>View on GitHub <ArrowUpRight size={14} /></a></div>
      <div className={styles.meta}>
        {StateIcon && <strong className={styles.state} data-state={pr.state}><StateIcon size={15} />{pr.state}</strong>}
        <span className={styles.branches}><code>{pr.head}</code> into <code>{pr.base}</code></span>
        <span className={styles.diffStat}><span className={styles.add}>+{pr.additions}</span> <span className={styles.del}>−{pr.deletions}</span> · {pr.changedFiles} {pr.changedFiles === 1 ? "file" : "files"}</span>
      </div>
    </header>
    <section className={styles.conversation} aria-label="Conversation">
      <ol className={styles.timeline}>
        <ConversationCard author={pr.author} body={pr.body} description authorBadge={pr.author !== "GitHub"} href={pr.url} />
        {comments.map(comment => <ConversationCard key={comment.anchor} author={comment.author} body={comment.body}
          authorBadge={comment.author === pr.author && pr.author !== "GitHub"} date={comment.createdAt}
          location={comment.location} resolved={comment.resolved} href={`${pr.url}#${comment.anchor}`} />)}
      </ol>
      <div className={styles.conversationFooter}>
        {pr.comments === null && <span>Comments could not be loaded.</span>}
        {pr.inlineComments === null && <span>Code comments could not be loaded.</span>}
        {pr.moreComments && <a href={pr.url}>View all comments on GitHub</a>}
        <a href={pr.url + "#issuecomment-new"}>Comment on GitHub <ArrowUpRight size={14} /></a>
      </div>
    </section>
    <details className={styles.checkPanel}><summary>CI checks {pr.checks && <span>{pr.checks.length}{pr.moreChecks && "+"}</span>}</summary>
      {pr.checks === null ? <p>Check runs could not be loaded.</p> : !pr.checks.length ? <p>No check runs reported.</p> :
        <ul className={styles.checks}>{pr.checks.map((check, i) => <li key={i}><span>{check.name}</span><span data-result={check.status}>{check.status.replaceAll("_", " ")}</span></li>)}</ul>}
      {pr.moreChecks && <a href={pr.url + "/checks"}>View all checks on GitHub</a>}
    </details>
  </section>;
}

export function patchLines(patch: string) {
  let oldLine = 0, newLine = 0;
  return patch.split("\n").map(text => {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (hunk) { oldLine = Number(hunk[1]); newLine = Number(hunk[2]); }
    const kind = hunk ? "hunk" : text.startsWith("+") ? "add" : text.startsWith("-") ? "del" : text.startsWith(" ") ? "context" : "note";
    return { text, kind, left: kind === "del" || kind === "context" ? oldLine++ : undefined, right: kind === "add" || kind === "context" ? newLine++ : undefined };
  });
}

type Directory = { dirs: Map<string, Directory>; files: ReviewFile[] };
function fileTree(files: ReviewFile[]) {
  const root: Directory = { dirs: new Map(), files: [] };
  for (const file of files) {
    let dir = root;
    for (const name of file.path.split("/").slice(0, -1)) {
      if (!dir.dirs.has(name)) dir.dirs.set(name, { dirs: new Map(), files: [] });
      dir = dir.dirs.get(name)!;
    }
    dir.files.push(file);
  }
  return root;
}
function Tree({ dir, selected, select, counts }: { dir: Directory; selected: string; select: (path: string) => void; counts: Map<string, Findings> }) {
  const directories = [...dir.dirs].sort(([a], [b]) => a.localeCompare(b));
  return <ul>{directories.map(([name, child]) => {
    let path = name;
    while (child.dirs.size === 1 && !child.files.length) {
      const [next, nested] = child.dirs.entries().next().value!;
      path += "/" + next;
      child = nested;
    }
    return <li key={"dir/" + name}><details open><summary title={path}>
      <ChevronRight size={12} className={styles.caret} /><Folder size={15} className={styles.folderIcon} /><span>{path}</span>
    </summary><Tree dir={child} selected={selected} select={select} counts={counts} /></details></li>;
  })}
    {dir.files.map(file => {
      const findings = counts.get(file.path);
      return <li key={file.path}><button title={file.path} onClick={() => select(file.path)} aria-current={file.path === selected || undefined}>
        <FileIcon path={file.path} /><span>{file.path.split("/").at(-1)}</span>
        {findings && <small title="Findings">{findings[0].severity} ×{findings.length}</small>}
      </button></li>;
    })}</ul>;
}

function FileIcon({ path }: { path: string }) {
  const ext = path.toLowerCase().split(".").pop();
  if (ext === "ts" || ext === "tsx") return <FileCode2 size={15} className={styles.typedIcon} />;
  if (ext === "js" || ext === "jsx" || ext === "mjs" || ext === "cjs") return <FileCode2 size={15} className={styles.scriptIcon} />;
  if (ext === "css" || ext === "scss") return <Palette size={15} className={styles.styleIcon} />;
  if (ext === "json" || ext === "yaml" || ext === "yml" || ext === "toml") return <FileJson size={15} className={styles.configIcon} />;
  if (ext === "sql") return <Database size={15} className={styles.configIcon} />;
  if (ext === "md" || ext === "txt" || ext === "mdx") return <FileText size={15} className={styles.typedIcon} />;
  if (ext && ["svg", "png", "jpg", "webp", "gif"].includes(ext)) return <FileImage size={15} className={styles.styleIcon} />;
  return <FileCode2 size={15} />;
}
function InlineFinding({ finding }: { finding: Findings[number] }) {
  return <details className={styles.finding}><summary><b>{finding.severity}</b> {finding.title}</summary><p>{finding.reason}</p>{finding.suggestion && <p>{finding.suggestion}</p>}</details>;
}
function FilePatch({ file, findings }: { file: ReviewFile; findings: Findings }) {
  const lines = useMemo(() => patchLines(file.patch || ""), [file.patch]);
  const [limit, setLimit] = useState(400);
  const byLine = new Map<number, Findings>();
  for (const finding of findings) {
    const at = finding.location?.start_line ?? 0;
    if (!byLine.has(at)) byLine.set(at, []);
    byLine.get(at)!.push(finding);
  }
  const displayed = new Set(lines.map(row => row.right));
  const incomplete = !!file.patch && (lines.filter(line => line.kind === "add").length < file.additions || lines.filter(line => line.kind === "del").length < file.deletions);
  return <>
    {incomplete && <p>GitHub returned a partial patch for this file.</p>}
    {file.patch ? <div className={styles.patch} aria-label="Unified diff">{lines.slice(0,limit).map((row, index) => <Fragment key={index}>
      <div className={styles.line} data-kind={row.kind}><span>{row.left}</span><span>{row.right}</span><code>{row.text}</code></div>
      {row.right !== undefined && byLine.get(row.right)?.map(f => <InlineFinding key={f.id} finding={f} />)}
    </Fragment>)}{lines.length > limit && <button onClick={() => setLimit(n => n + 400)}>Show more lines</button>}</div>
      : <p>GitHub supplied file metadata without a text patch.</p>}
    {findings.filter(f => !f.location?.start_line || !displayed.has(f.location.start_line)).map(f => <InlineFinding key={f.id} finding={f} />)}
  </>;
}

export function CodePanel({ endpoint, findings }: { endpoint: string; findings: Findings }) {
  const { value, message } = usePreview<CodePreview>(endpoint);
  const [filter,setFilter] = useState(""), [selected,setSelected] = useState("");
  const files = useMemo(() => (value?.files || []).filter(file => file.path.toLowerCase().includes(filter.toLowerCase())), [value,filter]);
  const tree = useMemo(() => fileTree(files), [files]);
  if (!value) return message;
  const index = Math.max(0, files.findIndex(file => file.path === selected)), file = files[index];
  const counts = new Map<string, Findings>();
  for (const f of findings) if (f.location) {
    const group = counts.get(f.location.path) ?? [];
    group.push(f);
    counts.set(f.location.path, group);
  }
  for (const group of counts.values()) group.sort((a,b) => a.severity.localeCompare(b.severity));
  return <section className={styles.codePanel}><div className={styles.heading}><h3>Changed files <small>{value.files.length}</small></h3>
    <a href={value.url}><code>{value.base.slice(0,7)}…{value.head.slice(0,7)}</code><ArrowUpRight size={14} /></a></div>
    {value.limited && <p>Showing the first 300 files returned by GitHub.</p>}
    <div className={styles.diffLayout}><nav className={styles.tree} aria-label="Changed files"><label><Search size={15} /><input aria-label="Filter files" placeholder="Filter files…" value={filter} onChange={e => setFilter(e.target.value)} /></label>
      <div className={styles.treeScroll}><Tree dir={tree} selected={file?.path || ""} select={setSelected} counts={counts} /></div></nav>
      {file ? <article className={styles.file}><header><div className={styles.fileName}><code>{file.path}</code><small>{file.previousPath ? "Renamed from " + file.previousPath : file.status}</small></div>
        <span className={styles.add}>+{file.additions}</span><span className={styles.del}>−{file.deletions}</span>
        <div className={styles.toolbar}><span>File {index + 1} of {files.length}</span>
          <button aria-label="Previous file" disabled={!index} onClick={() => setSelected(files[index-1].path)}><ChevronLeft size={16}/></button>
          <button aria-label="Next file" disabled={index === files.length - 1} onClick={() => setSelected(files[index+1].path)}><ChevronRight size={16}/></button>
        </div></header>
        <FilePatch key={file.path} file={file} findings={findings.filter(f => f.location?.path === file.path)} />
      </article> : <p>{filter ? "No matching files." : "No files changed in this comparison."}</p>}</div>
  </section>;
}
