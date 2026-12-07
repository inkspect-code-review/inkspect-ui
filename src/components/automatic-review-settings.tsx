"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { checkThresholdLabels, loadReviewSettings, saveReviewSetting, type ReviewSettings } from "./review-settings-data";
import styles from "./settings.module.css";
import shared from "./dashboard.module.css";
import { useDashboardEdition } from "./dashboard-edition";
import { useNotifications } from "./notification-toast";
import { SearchableSelect } from "./ui/searchable-select";
import { Switch } from "./ui/switch";

export function AutomaticReviewSettings({ organizationId }: { organizationId: string }) {
  const edition = useDashboardEdition();
  const { notify, clearToast } = useNotifications();
  const [settings, setSettings] = useState<ReviewSettings | null>(null);
  const [roundLimit, setRoundLimit] = useState("");
  const [authors, setAuthors] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await loadReviewSettings(organizationId, signal);
      if (!signal?.aborted) { setSettings(data); setRoundLimit(String(data.automatic_round_limit)); setAuthors((data.ignored_authors ?? []).join("\n")); setLoadFailed(false); }
    } catch (error) {
      if (!signal?.aborted) {
        setLoadFailed(true);
        notify("error", error instanceof Error ? error.message : "Could not load automatic review settings.");
      }
    }
  }, [organizationId, notify]);
  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => load(controller.signal));
    return () => controller.abort();
  }, [load]);
  async function change<K extends Exclude<keyof ReviewSettings, "can_manage">>(field: K, value: ReviewSettings[K]) {
    if (pending.current || !settings?.can_manage) return;
    pending.current = true; setBusy(true); clearToast();
    try {
      const data = await saveReviewSetting(organizationId, field, value);
      setSettings(data); notify("success", "Settings saved.");
      if (field === "automatic_round_limit") setRoundLimit(String(data.automatic_round_limit));
      if (field === "ignored_authors") setAuthors(data.ignored_authors.join("\n"));
    } catch (error) { notify("error", error instanceof Error ? error.message : "Could not save automatic review settings."); }
    finally { pending.current = false; setBusy(false); }
  }
  function renderSwitch(id: string, field: "automatic" | "auto_fix") {
    return <div className={styles.automaticToggle}>
      {settings ? <>
        <label htmlFor={id} aria-hidden="true">{settings[field] ? "On" : "Off"}</label>
        <Switch id={id} checked={settings[field]} disabled={!settings.can_manage || busy}
          onCheckedChange={checked => void change(field, checked)} />
      </> : loadFailed ? "Unavailable" : "Loading…"}
    </div>;
  }
  return <section className={styles.section} aria-labelledby="automatic-review-heading" aria-busy={busy}>
    <header className={styles.sectionHeader}><div><h2 id="automatic-review-heading">Automatic reviews</h2><p>Keep pull requests reviewed as your code changes.</p></div></header>
    <div className={styles.row}>
      <div className={styles.fieldDescription}><label htmlFor="automatic-reviews">Review pull requests automatically</label><p>Review new pull requests and pushes, post findings on the relevant lines, and keep the first comment updated with the latest report. Reply “fixed” or “review again” for a follow-up.</p></div>
      <div className={styles.field}>
        {renderSwitch("automatic-reviews", "automatic")}
        <p className={styles.hint}>{edition.automaticReviewNote}</p>
        {settings && !settings.can_manage && <p className={styles.hint}>Only workspace owners and admins can change this.</p>}
      </div>
    </div>
    <form className={styles.row} onSubmit={event => {
      event.preventDefault();
      void change("automatic_round_limit", Number(roundLimit));
    }}>
      <div className={styles.fieldDescription}>
        <label htmlFor="automatic-round-limit">Automatic review rounds per PR</label>
        <p id="automatic-round-limit-help">Pause after this many automatic reviews on a pull request. Each PR has its own count. Enter 0 for unlimited rounds.</p>
      </div>
      <div className={styles.field}>
        <input id="automatic-round-limit" className={styles.input} type="number" min={0} max={2147483647} step={1} required
          aria-describedby="automatic-round-limit-help" value={roundLimit} disabled={!settings?.can_manage || busy}
          onChange={event => setRoundLimit(event.target.value)} />
        <div className={styles.authorActions}>
          <button type="submit" className={shared.primaryButton}
            disabled={!settings?.can_manage || busy || roundLimit === "" || Number(roundLimit) === settings.automatic_round_limit}>Save limit</button>
        </div>
      </div>
    </form>
    <div className={styles.row}>
      <div className={styles.fieldDescription}>
        <label htmlFor="check-threshold">GitHub check failure threshold</label>
        <p id="check-threshold-help">New PR checks fail when a finding reaches this severity or higher.</p>
      </div>
      <div className={styles.field}>
        <select id="check-threshold" className={styles.input} aria-describedby="check-threshold-help"
          value={settings?.check_threshold ?? "P0"} disabled={!settings?.can_manage || busy}
          onChange={event => void change("check_threshold", event.target.value as ReviewSettings["check_threshold"])}>
          {Object.entries(checkThresholdLabels).map(([value, label]) => <option key={value} value={value}>{value} · {label}</option>)}
        </select>
      </div>
    </div>
    <div className={styles.row}>
      <div className={styles.fieldDescription}>
        <label htmlFor="review-language">Review language</label>
        <p>Match the language of the PR title and description, or always write reviews in English. Unclear PRs use English.</p>
      </div>
      <div className={styles.field}>
        <SearchableSelect id="review-language" label="Review language" value={settings ? settings.review_language ?? "english" : ""}
          placeholder={loadFailed ? "Unavailable" : "Loading…"} disabled={!settings?.can_manage || busy}
          options={[{ value: "english", label: "English" }, { value: "pull_request", label: "Match pull request language" }]}
          searchPlaceholder="Search options…" emptyMessage="No matching options."
          onValueChange={value => {
            if ((value === "english" || value === "pull_request") && value !== settings?.review_language) void change("review_language", value);
          }} />
      </div>
    </div>
    <div className={styles.row}>
      <div className={styles.fieldDescription}>
        <h3 id="diagram-direction">PR diagram layout</h3>
        <p id="diagram-direction-help">Choose the flow direction for diagrams in new GitHub pull request reviews.</p>
      </div>
      <div className={styles.diagramDirections} role="radiogroup" aria-labelledby="diagram-direction" aria-describedby="diagram-direction-help">
        {(["TD", "LR"] as const).map(direction => <label key={direction}>
          <input type="radio" name="diagram-direction" value={direction} checked={(settings?.diagram_direction ?? "TD") === direction}
            disabled={!settings?.can_manage || busy} onChange={() => void change("diagram_direction", direction)} />
          {direction === "TD" ? "Top to bottom" : "Left to right"}
        </label>)}
      </div>
    </div>
    <div className={styles.row}>
      <div className={styles.fieldDescription}><label htmlFor="auto-fix">Auto fix</label><p>Automatically fix findings after a review and commit the changes to the same PR. If automatic reviews are on, the new commit is reviewed again.</p></div>
      <div className={styles.field}>
        {renderSwitch("auto-fix", "auto_fix")}
        <p className={styles.hint}>{edition.automaticFixNote}</p>
      </div>
    </div>
    <form className={styles.row} onSubmit={event => { event.preventDefault(); void change("ignored_authors", authors.split(/[\n,]/).map(value => value.trim()).filter(Boolean)); }}>
      <div className={styles.fieldDescription}><label htmlFor="ignored-pr-authors">Ignored PR authors</label><p>Skip automatic reviews, GitHub replies and automatic fixes for PRs opened by these accounts across this workspace. You can still start reviews manually in Inkspect.</p></div>
      <div className={styles.field}>
        <textarea id="ignored-pr-authors" className={`${styles.input} ${styles.authorList}`} rows={4} value={authors} placeholder={"dependabot[bot]\nrenovate[bot]"} disabled={!settings?.can_manage || busy} aria-describedby="ignored-pr-authors-hint" onChange={event => setAuthors(event.target.value)} />
        <p id="ignored-pr-authors-hint" className={styles.hint}>One GitHub username per line, or separated by commas. Use the full bot login, including [bot]. Names are not case-sensitive. Up to 100 accounts; leave empty to review all authors.</p>
        <div className={styles.authorActions}>
          <button className={shared.secondaryButton} type="button" disabled={!settings?.can_manage || busy} onClick={() => setAuthors(value => [...new Set([...value.split(/[\n,]/).map(entry => entry.trim()).filter(Boolean), "dependabot[bot]"])].join("\n"))}>Add Dependabot</button>
          <button className={shared.primaryButton} type="submit" disabled={!settings?.can_manage || busy}>{busy ? "Saving…" : "Save ignored authors"}</button>
        </div>
      </div>
    </form>
    {loadFailed && <button type="button" className={shared.secondaryButton} onClick={() => { clearToast(); void load(); }}>Retry loading automatic review settings</button>}
  </section>;
}
