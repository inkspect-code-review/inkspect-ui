import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parseHTML } from "linkedom";
import postcss from "postcss";

test("diagram radios use compact dimensions and skip full-width text field sizing", async () => {
  const { document } = parseHTML('<div class="diagramDirections"><label><input type="radio">Top to bottom</label></div>');
  const radio = document.querySelector("input")!;
  const sizing = new Map<string, string>();
  for (const file of ["styles/globals.css", "components/settings.module.css"]) {
    const css = await readFile(new URL(`../../src/${file}`, import.meta.url), "utf8");
    postcss.parse(css).walkRules(rule => {
      if (!rule.selector.includes("input")) return;
      rule.walkDecls(/^(width|height|min-height|padding)$/, decl => {
        if (radio.matches(rule.selector)) sizing.set(decl.prop, decl.value);
      });
    });
  }
  assert.equal(sizing.get("width"), "16px");
  assert.equal(sizing.get("height"), "16px");
  assert.equal(sizing.has("min-height"), false);
  assert.equal(sizing.has("padding"), false);
});

test("both diagram canvases and fallback shapes keep their theme colors after the CSS cascade", async () => {
  const { document } = parseHTML('<figure><div class="publishedGraph"></div><div class="graphScroll"><svg><g class="node"><rect></rect><text></text></g><g class="issueNode"><rect></rect><text></text></g></svg></div></figure>');
  const css = postcss.parse(await readFile(new URL("../../src/components/reviews.module.css", import.meta.url), "utf8"));
  for (const [selector, prop, token] of [
    [".publishedGraph", "background", "bg"], [".graphScroll", "background", "bg"],
    [".node rect", "fill", "raised"], [".node rect", "stroke", "muted"], [".node text", "fill", "text"],
    [".issueNode rect", "stroke", "error-text"], [".issueNode text", "fill", "error-text"],
  ]) {
    const element = document.querySelector(selector)!;
    let color;
    css.walkRules(rule => {
      if (!rule.selector.includes(selector.split(" ")[0])) return;
      if (element.matches(rule.selector)) rule.walkDecls(prop, decl => { color = decl.value; });
    });
    assert.equal(color, "var(--dash-" + token + ")", selector + " " + prop);
  }
});
