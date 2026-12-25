import { test } from "node:test";
import assert from "node:assert/strict";
import { drawSvg, safeHex } from "../lib/art.ts";

test("safeHex keeps real colours and replaces anything else", () => {
  assert.equal(safeHex("#2433FF"), "#2433ff");
  assert.equal(safeHex('red"/><script>'), "#8e9196");
  assert.equal(safeHex(undefined), "#8e9196");
});

test("drawings never carry markup from the colour or label", () => {
  const svg = drawSvg({ t: "top", neck: "hood", stripe: '"/><script>x</script>' }, '#fff"/><script>', {
    id: "a:b<c>", label: 'Hoodie "<b>"',
  });
  assert.ok(!svg.includes("<script"), "no script tags");
  assert.ok(!svg.includes("<b>"), "label is escaped");
  assert.ok(svg.startsWith("<svg") && svg.endsWith("</svg>"));
});

test("every drawing type renders", () => {
  for (const d of [
    { t: "top" as const, neck: "polo" as const, sleeve: "short" as const },
    { t: "set" as const, a: { neck: "crew" as const }, b: { cuff: true } },
    { t: "moto" as const },
    { t: "socks" as const, trim: "#2433ff", grip: true },
    { t: "tool" as const, k: "needle" as const },
  ]) {
    assert.match(drawSvg(d, "#151515", { id: "x", label: "x" }), /<path/);
  }
});
