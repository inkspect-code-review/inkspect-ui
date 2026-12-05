"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { unified } from "unified";
import remarkParse from "remark-parse";
import { reportBrowserError } from "@inkspect/core/lib/diagnostics/client";
import type { ReviewReport } from "@inkspect/core/lib/review-types";
import { useDashboardTheme } from "./theme-provider";
import styles from "./reviews.module.css";

export function publishedDiagramSource(summary?: string) {
  if (!summary) return;
  for (const block of unified().use(remarkParse).parse(summary).children) {
    if (block.type === "code" && block.lang === "mermaid") return block.value;
  }
}

// An SVG served as an image cannot inherit custom properties from the dashboard.
export function themedFlowchart(source: string, styles: CSSStyleDeclaration) {
  const color = (name: string) => styles.getPropertyValue("--dash-" + name).trim();
  const background = color("bg"), surface = color("raised"), text = color("text"), line = color("muted");
  const themeVariables = {
    darkMode: color("scheme") === "dark", background, primaryColor: surface,
    primaryBorderColor: line, nodeBorder: line, nodeBkg: surface, primaryTextColor: text, textColor: text,
    nodeTextColor: text, edgeLabelBackground: background,
    lineColor: line, defaultLinkColor: line, arrowheadColor: line,
    fontFamily: styles.fontFamily,
  };
  // Published reports use explicit colors on these two semantic classes.
  const themedSource = source.replace(/^([ \t]*classDef (issue|decision))[ \t]+[^\r\n]+$/gm, (_, prefix: string, kind: string) => {
    const colors = kind === "issue"
      ? [color("error-bg"), color("error-text"), color("error-text")]
      : [surface, color("warning-text"), text];
    return `${prefix} fill:${colors[0]},stroke:${colors[1]},color:${colors[2]}`;
  });
  return { source: themedSource, themeVariables };
}

export function PublishedReviewDiagram({ source, diagram, fallback }: {
  source: string; diagram: NonNullable<ReviewReport["diagram"]>; fallback: ReactNode;
}) {
  const { theme } = useDashboardTheme();
  const frame = useRef<HTMLElement>(null);
  const [image, setImage] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function render() {
      const { default: mermaid } = await import("mermaid");
      if (!active || !frame.current) return;
      const chart = themedFlowchart(source, getComputedStyle(frame.current));
      mermaid.initialize({ theme: "base", themeVariables: chart.themeVariables, startOnLoad: false, securityLevel: "strict", suppressErrorRendering: true, htmlLabels: false, flowchart: { useMaxWidth: false } });
      const host = document.createElement("div");
      host.className = styles.diagramMeasurement;
      host.setAttribute("aria-hidden", "true");
      document.body.append(host);
      try {
        const { svg } = await mermaid.render("review-" + crypto.randomUUID(), chart.source, host);
        if (active) setImage("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
      } finally {
        host.remove();
      }
    }
    render().catch(error => {
      if (active) {
        reportBrowserError("browser.review.diagram", error);
        setFailed(true);
      }
    });
    return () => { active = false; };
  }, [source, theme]);

  if (failed) return fallback;
  const labels = new Map(diagram.nodes.map(node => [node.id, node.label]));
  const connections = diagram.edges.map(edge =>
    [labels.get(edge.from), edge.label, labels.get(edge.to)].filter(Boolean).join(" → ")
  );
  const description = [diagram.title, ...labels.values(), ...connections].join(". ");
  return <figure ref={frame} className={styles.diagram}>
    <figcaption><strong>{diagram.title}</strong><span>{diagram.view === "proposed" ? "Proposed behavior" : "Current behavior"}</span></figcaption>
    <div className={styles.publishedGraph} aria-busy={!image}>
      {image
        // Mermaid produces an SVG with intrinsic dimensions. Keep it in an isolated image.
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={image} alt={description} />
        : <span role="status">Loading diagram…</span>}
    </div>
  </figure>;
}
