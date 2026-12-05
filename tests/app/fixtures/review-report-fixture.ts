import type { ReportResponse } from "@inkspect/core/lib/review-types";

export function reviewReportFixture(): ReportResponse {
  const revision = { repository_id: "1", revision_id: "a".repeat(40) };
  return {
    freshness_check: "unavailable", freshness_checked_at: "2026-10-29T10:00:00Z", fix_prompt: "Fix the boundary", finding_prompts: { F1: "Test perfect squares" },
    report: {
      decision: "needs_changes", summary: "Boundary error in math helpers.",
      scores: { code_quality: { score: 3, rationale: "Missing boundary test", to_improve: "Include the square-root boundary" }, security: { score: 5, rationale: "No sensitive operations" } },
      change_alignment: { level: "partial", rationale: "Prime factors can be composite" },
      run: { id: "run", status: "completed", freshness: "stale", coverage_complete: false, target: revision, base: revision, model: { provider: "bedrock", model_id: "test" }, exclusions: { excluded_files: 2, ignore: { revision, digest: "b".repeat(64) } } },
      findings: [{ id: "F1", title: "Include the boundary", severity: "P1", reason: "<script>unsafe()</script>", suggestion: "Use <=", verification: "Run perfect-square tests", location: { path: "src/math.ts", start_line: 12, end_line: 14 }, evidence_ids: ["E1"] }],
      evidence: [{ id: "E1", kind: "source", origin: "repository", outcome: "observed", revision }],
      verification_gaps: [{ reason: "Tests could not run", blocking: true }], assessments: [],
      diagram: { title: "Math flow", view: "current", nodes: [{ id: "a", label: "Input" }], edges: [] },
    },
  };
}
