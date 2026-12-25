export type PageLink = { href: string; text: string };
export type ReadableHtml = { text: string; links: PageLink[]; contactLinks: string[] };

const newLineTags = new Set(
  "address article aside blockquote body br dd div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tbody tfoot thead title tr ul".split(
    " ",
  ),
);
const spaceTags = new Set(["td", "th", "button", "label", "input", "img"]);
const droppedTags = new Set(["script", "style", "template", "svg", "iframe", "object", "noembed", "noframes", "math", "select"]);

const socialHosts =
  /^(?:[a-z0-9-]+\.)*(?:instagram\.com|facebook\.com|fb\.com|linkedin\.com|tiktok\.com|twitter\.com|x\.com|threads\.net|threads\.com|youtube\.com|youtu\.be|pinterest\.[a-z.]+|wa\.me|whatsapp\.com|linktr\.ee)$/;

const longestLink = 2000;

const entities: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ensp: " ", emsp: " ", thinsp: " ", shy: "", zwnj: "", zwj: "",
  Tab: " ", NewLine: "\n", commat: "@", period: ".", colon: ":", comma: ",", lpar: "(", rpar: ")", plus: "+", num: "#",
  sol: "/", lowbar: "_", hyphen: "-", dash: "-", ndash: "–", mdash: "—", lsquo: "‘", rsquo: "’", sbquo: "‚", ldquo: "“",
  rdquo: "”", bdquo: "„", laquo: "«", raquo: "»", lsaquo: "‹", rsaquo: "›", hellip: "…", bull: "•", middot: "·",
  copy: "©", reg: "®", trade: "™", deg: "°", times: "×", divide: "÷", plusmn: "±", frac12: "½", frac14: "¼", frac34: "¾",
  sect: "§", para: "¶", dagger: "†", euro: "€", pound: "£", yen: "¥", cent: "¢", iexcl: "¡", iquest: "¿", ordf: "ª",
  ordm: "º", sup1: "¹", sup2: "²", sup3: "³", micro: "µ", larr: "←", rarr: "→", uarr: "↑", darr: "↓",
  Agrave: "À", Aacute: "Á", Acirc: "Â", Atilde: "Ã", Auml: "Ä", Aring: "Å", AElig: "Æ", Ccedil: "Ç", Egrave: "È",
  Eacute: "É", Ecirc: "Ê", Euml: "Ë", Igrave: "Ì", Iacute: "Í", Icirc: "Î", Iuml: "Ï", ETH: "Ð", Ntilde: "Ñ",
  Ograve: "Ò", Oacute: "Ó", Ocirc: "Ô", Otilde: "Õ", Ouml: "Ö", Oslash: "Ø", Ugrave: "Ù", Uacute: "Ú", Ucirc: "Û",
  Uuml: "Ü", Yacute: "Ý", THORN: "Þ", szlig: "ß", agrave: "à", aacute: "á", acirc: "â", atilde: "ã", auml: "ä",
  aring: "å", aelig: "æ", ccedil: "ç", egrave: "è", eacute: "é", ecirc: "ê", euml: "ë", igrave: "ì", iacute: "í",
  icirc: "î", iuml: "ï", eth: "ð", ntilde: "ñ", ograve: "ò", oacute: "ó", ocirc: "ô", otilde: "õ", ouml: "ö",
  oslash: "ø", ugrave: "ù", uacute: "ú", ucirc: "û", uuml: "ü", yacute: "ý", thorn: "þ", yuml: "ÿ", OElig: "Œ",
  oelig: "œ", Scaron: "Š", scaron: "š", Yuml: "Ÿ", Zcaron: "Ž", zcaron: "ž", Lstrok: "Ł", lstrok: "ł",
};

function decode(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(/&(?:#x([0-9a-f]{1,8});?|#([0-9]{1,8});?|([a-z][a-z0-9]{1,8});)/gi, (whole, hex, decimal, name) => {
    if (name) return Object.hasOwn(entities, name) ? entities[name] : whole;
    const code = hex ? parseInt(hex, 16) : Number(decimal);
    if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "\uFFFD";
    return String.fromCodePoint(code);
  });
}

function oneLine(text: string): string {
  return text.replace(/\p{Cf}+/gu, "").replace(/[\s\p{Cc}]+/gu, " ").trim();
}

function textPart(html: string): string {
  return decode(html.replace(/\s+/g, " "));
}

type Tag = { name: string; closing: boolean; attributes: Map<string, string>; end: number };

const nameAt = /[a-z][^\s/>]*/iy;
const spacesAt = /[\s/]*/y;
const attributeAt = /[^\s/>=][^\s/>=]*/y;
const equalsAt = /\s*=\s*/y;
const bareValueAt = /[^\s>]*/y;

function take(pattern: RegExp, html: string, at: number): string {
  pattern.lastIndex = at;
  return pattern.exec(html)?.[0] ?? "";
}

function readTag(html: string, start: number): Tag | null {
  const closing = html[start + 1] === "/";
  let at = start + (closing ? 2 : 1);
  const name = take(nameAt, html, at);
  if (!name) return null;
  at += name.length;
  const attributes = new Map<string, string>();
  while (at < html.length) {
    at += take(spacesAt, html, at).length;
    if (html[at] === ">") return { name: name.toLowerCase(), closing, attributes, end: at + 1 };
    const attribute = take(attributeAt, html, at);
    if (!attribute) {
      at++;
      continue;
    }
    at += attribute.length;
    const equals = take(equalsAt, html, at);
    let value = "";
    if (equals) {
      at += equals.length;
      const quote = html[at];
      if (quote === '"' || quote === "'") {
        const close = html.indexOf(quote, at + 1);
        if (close < 0) break;
        value = html.slice(at + 1, close);
        at = close + 1;
      } else {
        value = take(bareValueAt, html, at);
        at += value.length;
      }
    }
    const key = attribute.toLowerCase();
    if (!attributes.has(key)) attributes.set(key, value);
  }
  return { name: name.toLowerCase(), closing, attributes, end: html.length };
}

function contactValue(href: string): string | null {
  const scheme = /^(mailto|tel):/i.exec(href)?.[1].toLowerCase();
  if (!scheme) return null;
  let value = href.slice(scheme.length + 1).split("?", 1)[0];
  try {
    value = decodeURIComponent(value);
  } catch {}
  value = oneLine(value);
  return value ? `${scheme}:${value}` : null;
}

function socialValue(href: string): string | null {
  const address = href.startsWith("//") ? `https:${href}` : href;
  if (!/^https?:/i.test(address) || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (!socialHosts.test(url.hostname)) return null;
  url.username = "";
  url.password = "";
  return url.href;
}

export function readHtml(html: string): ReadableHtml {
  const parts: string[] = [];
  const links: PageLink[] = [];
  const contactLinks = new Set<string>();
  let link: { href: string; from: number } | null = null;
  let at = 0;

  const closeLink = () => {
    if (!link) return;
    const { href, from } = link;
    link = null;
    const text = oneLine(parts.slice(from).join(""));
    const kept = contactValue(href) ?? socialValue(href);
    if (kept) {
      contactLinks.add(kept);
      parts.push(` (${kept}) `);
    }
    else links.push({ href, text });
  };

  while (at < html.length) {
    const open = html.indexOf("<", at);
    if (open < 0) {
      parts.push(textPart(html.slice(at)));
      break;
    }
    if (open > at) parts.push(textPart(html.slice(at, open)));

    if (html.startsWith("<!--", open)) {
      const close = html.indexOf("-->", open + 4);
      if (close < 0) break;
      at = close + 3;
      continue;
    }
    if (html[open + 1] === "!" || html[open + 1] === "?") {
      const close = html.indexOf(">", open);
      if (close < 0) break;
      at = close + 1;
      continue;
    }
    const tag = readTag(html, open);
    if (!tag) {
      parts.push("<");
      at = open + 1;
      continue;
    }
    at = tag.end;

    if (droppedTags.has(tag.name)) {
      const empty = html[tag.end - 2] === "/" && (tag.name === "svg" || tag.name === "math");
      if (!tag.closing && !empty) {
        const close = new RegExp(`</${tag.name}(?=[\\s/>])`, "gi");
        close.lastIndex = at;
        const found = close.exec(html);
        if (!found) break;
        at = readTag(html, found.index)!.end;
      }
      parts.push(" ");
      continue;
    }

    if (tag.name === "a") {
      closeLink();
      const href = oneLine(decode(tag.attributes.get("href") ?? ""));
      if (!tag.closing && href && href.length <= longestLink) link = { href, from: parts.length };
    } else if (tag.name === "meta" && tag.attributes.get("name")?.toLowerCase() === "description") {
      parts.push("\n", decode(tag.attributes.get("content") ?? ""), "\n");
    } else if (newLineTags.has(tag.name)) {
      parts.push("\n");
    } else if (spaceTags.has(tag.name)) {
      parts.push(" ");
    }
  }
  closeLink();

  return { text: tidyText(parts.join("")), links, contactLinks: [...contactLinks] };
}

export function tidyText(text: string): string {
  return text
    .split(/[\r\n]+/)
    .map(oneLine)
    .filter(Boolean)
    .join("\n");
}
