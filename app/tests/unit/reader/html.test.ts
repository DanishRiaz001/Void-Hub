// @vitest-environment node
import { expect, test } from "vitest";
import { readHtml } from "@/lib/reader/html";

const text = (html: string) => readHtml(html).text;

test("keeps readable words and drops scripts, styles and comments", () => {
  const html = `<!DOCTYPE html><html><head><title>Kerb &amp; Co</title>
    <meta name="description" content="Hoodies &#38; more"><style>.a{color:red}</style>
    <script>var hidden = "secret@evil.example"; "</scr" + "ipt>"</script></head>
    <body><!-- note@evil.example --><h1>Our
      story</h1><p>Made in <b>small</b> runs.<br>Since&nbsp;2019</p>
    <SCRIPT type="x">more()</SCRIPT ><svg><title>icon</title></svg><svg/><p>End &lt;here&gt; 3 < 4</p>
    <select><option>Albania</option></select></body></html>`;
  expect(text(html)).toBe("Kerb & Co\nHoodies & more\nOur story\nMade in small runs.\nSince 2019\nEnd <here> 3 < 4");
});

test("keeps mail, phone and social addresses next to their words", () => {
  const html = `<a href="mailto:Hello%40brand.example?subject=Hi&amp;body=x">Write to us</a>
    <a href='tel:+1 503-555-0100'>Call</a> <a href=//www.instagram.com/brand>Follow</a>
    <a href="https://notinstagram.com/x">Other</a><a href="javascript:alert(1)">Run</a>`;
  expect(text(html)).toBe(
    "Write to us (mailto:Hello@brand.example) Call (tel:+1 503-555-0100) Follow (https://www.instagram.com/brand) OtherRun",
  );
});

test("reads an address split by tags, codes or invisible marks as one", () => {
  expect(text("<p><span>info</span>&#64;<!-- x -->brand&#x2e;example</p>")).toBe("info@brand.example");
  expect(text("<p>info@&#8203;brand.&shy;example</p>")).toBe("info@brand.example");
});

test("returns ordinary links with their words", () => {
  expect(readHtml('<a class="x" href="/pages/contact"><span>Contact</span> us</a>').links).toEqual([
    { href: "/pages/contact", text: "Contact us" },
  ]);
});

test("does not treat words after an entity name in an address as a code", () => {
  expect(readHtml('<a href="/contact?a=1&copy=2">x</a>').links[0].href).toBe("/contact?a=1&copy=2");
});

test.each([
  ["open tags", "<div>".repeat(400_000)],
  ["brackets", "<".repeat(2_000_000)],
  ["comments", "<!--".repeat(500_000)],
  ["attributes", `<a ${Array.from({ length: 250_000 }, (_, i) => `a${i}`).join(" ")}>`],
  ["quotes", '<a b="'.repeat(330_000)],
  ["scripts", "<script>".repeat(250_000)],
  ["closed scripts", "<script></script>".repeat(110_000)],
  ["links", '<a href="/x">'.repeat(150_000)],
  ["codes", "&#".repeat(1_000_000)],
  ["spaces", " ".repeat(2_000_000) + "x"],
  ["equals", `<a ${"= ".repeat(900_000)}>`],
])("2 MB of %s does not hang the app", (_name, html) => {
  const started = performance.now();
  readHtml(html);
  expect(performance.now() - started).toBeLessThan(3000);
});
