/**
 * Drawn stand-in pictures for products without photos. Returns SVG markup.
 * Every colour passes through safeHex, so data from the database can never
 * inject markup.
 */
import type { Drawing, PantsDrawing, TopDrawing } from "./types";

const HEX = /^#[0-9a-f]{6}$/i;
export const safeHex = (h: unknown, fallback = "#8e9196") =>
  typeof h === "string" && HEX.test(h) ? h.toLowerCase() : fallback;

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const lum = (h: string) => {
  const n = parseInt(h.slice(1), 16);
  return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255;
};

export function shade(h: string, a: number) {
  const n = parseInt(h.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = a < 0 ? 0 : 255, p = Math.abs(a);
  r = Math.round(r + (t - r) * p); g = Math.round(g + (t - g) * p); b = Math.round(b + (t - b) * p);
  return "#" + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

type TopOpts = Omit<TopDrawing, "t"> & { c: string };

function top(o: TopOpts, g: string) {
  const c = o.c, d = shade(c, -0.15), dd = shade(c, -0.34), l = shade(c, 0.38);
  const tr = o.trim ? safeHex(o.trim) : lum(c) > 0.6 ? "#2a2a2a" : "#f4f4f0";
  const long = o.sleeve !== "short";
  const stripe = o.stripe ? safeHex(o.stripe) : null;
  const B = "M142 86 Q200 100 258 86 L272 96 L268 378 L132 378 L128 96 Z";
  const SL = long ? "M128 96 C108 104 96 128 91 168 L73 334 L105 341 L131 196 Z" : "M128 96 C110 102 92 118 82 146 L70 178 L108 192 L131 160 Z";
  const SR = long ? "M272 96 C292 104 304 128 309 168 L327 334 L295 341 L269 196 Z" : "M272 96 C290 102 308 118 318 146 L330 178 L292 192 L269 160 Z";
  let s = "";
  if (o.neck === "hood") s += `<path d="M152 94 C140 32 260 32 248 94 Z" fill="${dd}"/>`;
  s += `<path d="${SL}" fill="${c}"/><path d="${SR}" fill="${c}"/><path d="${B}" fill="${c}"/><path d="${SL}" fill="url(#${g})"/><path d="${SR}" fill="url(#${g})"/><path d="${B}" fill="url(#${g})"/>`;
  s += `<path d="M131 176 L141 182 L139 350 L132 352 Z" fill="${dd}" opacity=".28"/><path d="M269 176 L259 182 L261 350 L268 352 Z" fill="${dd}" opacity=".4"/>`;
  if (long) s += `<path d="M86 236 Q99 243 112 236 M80 286 Q94 293 107 286 M314 236 Q301 243 288 236 M320 286 Q306 293 293 286" stroke="${dd}" stroke-opacity=".4" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  if (o.armour) {
    const a = o.armour === true ? shade(c, lum(c) > 0.5 ? -0.32 : 0.26) : safeHex(o.armour);
    s += `<path d="M128 96 C112 102 101 118 97 140 L122 148 L135 104 Z" fill="${a}"/><path d="M272 96 C288 102 299 118 303 140 L278 148 L265 104 Z" fill="${a}"/><ellipse cx="91" cy="244" rx="13" ry="27" fill="${a}" transform="rotate(7 91 244)"/><ellipse cx="309" cy="244" rx="13" ry="27" fill="${a}" transform="rotate(-7 309 244)"/>`;
  }
  if (stripe) {
    if (long) s += `<path d="M124 101 C107 109 98 131 93 170 L76 333 M276 101 C293 109 302 131 307 170 L324 333" stroke="${stripe}" stroke-width="8" fill="none"/>`;
    else s += `<path d="M71 174 L108 188 M329 174 L292 188" stroke="${stripe}" stroke-width="9"/><path d="M135 198 L139 377 M265 198 L261 377" stroke="${stripe}" stroke-width="6"/>`;
  }
  if (o.rib !== false) {
    if (long) s += `<path d="M73 334 L105 341 L103 364 L71 357 Z" fill="${d}"/><path d="M327 334 L295 341 L297 364 L329 357 Z" fill="${d}"/>`;
    if (o.hem !== false) {
      let r = "";
      for (let x = 138; x < 266; x += 7) r += `M${x} 357 L${x} 377 `;
      s += `<path d="M132 352 L268 352 L268 380 L132 380 Z" fill="${d}"/><path d="${r}" stroke="${dd}" stroke-opacity=".35" stroke-width="1.5"/>`;
    }
  } else if (o.hem !== false) {
    s += `<path d="M135 368 L265 368" stroke="${dd}" stroke-opacity=".45" stroke-dasharray="5 4" stroke-width="1.6"/>`;
    if (!long) s += `<path d="M75 168 L111 182 M325 168 L289 182" stroke="${dd}" stroke-opacity=".45" stroke-dasharray="5 4" stroke-width="1.6"/>`;
  }
  if (o.pocket === "kanga") s += `<path d="M152 272 L248 272 L262 346 L138 346 Z" fill="${dd}" fill-opacity=".14"/><path d="M152 272 L248 272 M152 272 L138 346 M248 272 L262 346" stroke="${dd}" stroke-opacity=".55" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  if (o.pocket === "welt") s += `<path d="M150 302 L168 262 M250 302 L232 262" stroke="${dd}" stroke-width="4" stroke-linecap="round" opacity=".7"/>`;
  if (o.pocket === "chest") s += `<path d="M222 142 h30 v34 h-30 Z" fill="none" stroke="${dd}" stroke-opacity=".6" stroke-width="2.5"/>`;
  if (o.zip) {
    const y = o.neck === "hood" ? 108 : 92, y2 = o.hem === false ? 376 : 352;
    s += `<path d="M200 ${y} L200 ${y2}" stroke="${dd}" stroke-width="3.5"/><path d="M200 ${y} L200 ${y2}" stroke="${l}" stroke-width="1" stroke-dasharray="2 2" opacity=".7"/><rect x="196" y="${y + 6}" width="8" height="20" rx="3" fill="#c5cad0"/>`;
  }
  if (o.neck === "hood") {
    s += `<path d="M160 92 C162 52 238 52 240 92 Q200 126 160 92 Z" fill="${c}"/><path d="M160 92 C162 52 238 52 240 92 Q200 126 160 92 Z" fill="url(#${g})"/><path d="M172 92 C176 66 224 66 228 92 Q200 115 172 92 Z" fill="${dd}"/>`;
    s += `<path d="M190 108 C188 130 186 150 185 170 M210 108 C212 130 214 150 215 168" stroke="${tr}" stroke-width="3.5" fill="none" stroke-linecap="round"/><rect x="181.5" y="168" width="7" height="14" rx="2.5" fill="#c5cad0"/><rect x="211.5" y="166" width="7" height="14" rx="2.5" fill="#c5cad0"/>`;
  }
  if (o.neck === "crew") s += `<path d="M164 86 Q200 96 236 86 Q200 120 164 86 Z" fill="${dd}"/><path d="M164 86 Q200 120 236 86" stroke="${d}" stroke-width="9" fill="none"/>`;
  if (o.neck === "v") s += `<path d="M166 86 Q200 96 234 86 L200 134 Z" fill="${dd}"/><path d="M166 86 L200 134 L234 86" stroke="${stripe || d}" stroke-width="8" fill="none" stroke-linejoin="round"/>`;
  if (o.neck === "polo") s += `<path d="M166 86 Q200 96 234 86 Q200 108 166 86 Z" fill="${dd}"/><rect x="193" y="100" width="14" height="62" fill="${d}"/><circle cx="200" cy="118" r="3" fill="${l}"/><circle cx="200" cy="142" r="3" fill="${l}"/><path d="M162 80 L198 104 L184 128 L154 98 Z" fill="${c}"/><path d="M238 80 L202 104 L216 128 L246 98 Z" fill="${c}"/><path d="M162 80 L198 104 L184 128 L154 98 Z M238 80 L202 104 L216 128 L246 98 Z" fill="none" stroke="${dd}" stroke-opacity=".45" stroke-width="2"/>`;
  if (o.neck === "stand") s += `<path d="M168 66 L232 66 L236 94 Q200 104 164 94 Z" fill="${d}"/><path d="M168 66 L232 66" stroke="${l}" stroke-opacity=".6" stroke-width="2"/>`;
  s += `<path d="${long ? "M142 86 L128 96 C108 104 96 128 91 168 L73 334" : "M142 86 L128 96 C110 102 92 118 82 146 L70 178"}" stroke="${l}" stroke-opacity=".75" stroke-width="2" fill="none" stroke-linecap="round"/>`;
  return s;
}

function pants(o: PantsDrawing & { c: string }, g: string) {
  const c = o.c, d = shade(c, -0.15), dd = shade(c, -0.34), l = shade(c, 0.38), tr = lum(c) > 0.6 ? "#2a2a2a" : "#f4f4f0";
  const L = "M138 86 L262 86 L272 394 L214 398 L200 180 L186 398 L128 394 Z";
  let s = `<path d="${L}" fill="${c}"/><path d="${L}" fill="url(#${g})"/><path d="M200 180 L213 396 L205 396 L198 204 Z" fill="${dd}" opacity=".35"/>`;
  let r = "";
  for (let x = 144; x < 260; x += 7) r += `M${x} 64 L${x} 84 `;
  s += `<path d="M138 60 L262 60 L262 88 L138 88 Z" fill="${d}"/><path d="${r}" stroke="${dd}" stroke-opacity=".3" stroke-width="1.5"/>`;
  s += `<path d="M194 88 C192 104 190 116 188 130 M206 88 C208 104 210 116 212 128" stroke="${tr}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  s += `<path d="M146 98 Q158 126 150 152 M254 98 Q242 126 250 152 M150 250 Q164 256 178 250 M222 250 Q236 256 250 250" stroke="${dd}" stroke-opacity=".45" stroke-width="2.5" fill="none" stroke-linecap="round"/>`;
  if (o.stripe) s += `<path d="M139 92 L129 392 M261 92 L271 392" stroke="${safeHex(o.stripe)}" stroke-width="7"/>`;
  if (o.armour) {
    const a = safeHex(o.armour), ad = shade(a, -0.3);
    s += `<rect x="143" y="252" width="36" height="62" rx="16" fill="${a}"/><rect x="221" y="252" width="36" height="62" rx="16" fill="${a}"/><rect x="150" y="300" width="22" height="12" rx="6" fill="${ad}"/><rect x="228" y="300" width="22" height="12" rx="6" fill="${ad}"/>`;
  }
  if (o.cuff) s += `<path d="M128 394 L186 398 L185 420 L129 416 Z" fill="${d}"/><path d="M214 398 L272 394 L271 416 L215 420 Z" fill="${d}"/>`;
  s += `<path d="M138 86 L128 394" stroke="${l}" stroke-opacity=".75" stroke-width="2" fill="none"/>`;
  return s;
}

function sock(c: string, o: { trim: string; logo?: boolean; stripes?: boolean; grip?: boolean }, g: string) {
  const d = shade(c, -0.14), dd = shade(c, -0.32), l = shade(c, 0.4);
  let tr = safeHex(o.trim, "#2433ff");
  if (tr === c) tr = c === "#2433ff" ? "#f1f1ee" : "#2433ff";
  const S = "M150 40 L222 40 L222 236 C222 262 236 276 262 286 L300 300 C330 312 338 350 312 364 C296 372 262 372 226 360 L176 342 C150 332 150 306 150 284 Z";
  let r = "";
  for (let x = 156; x < 220; x += 7) r += `M${x} 44 L${x} 80 `;
  let s = `<path d="${S}" fill="${c}"/><path d="${S}" fill="url(#${g})"/><path d="M150 40 L222 40 L222 82 L150 82 Z" fill="${d}"/><path d="${r}" stroke="${dd}" stroke-opacity=".35" stroke-width="1.5"/>`;
  if (o.stripes) s += `<path d="M150 98 H222 M150 116 H222" stroke="${tr}" stroke-width="9"/>`;
  s += `<path d="M150 266 L150 290 C150 318 156 334 180 344 L200 350 C190 330 188 300 194 272 C180 270 164 268 150 266 Z" fill="${tr}"/><path d="M288 296 L300 300 C330 312 338 350 312 364 C302 369 290 371 276 371 C292 352 296 322 288 296 Z" fill="${tr}"/>`;
  s += `<path d="M176 342 L226 360 C262 372 296 372 312 364 C296 368 262 366 230 354 Z" fill="${dd}" opacity=".35"/>`;
  if (o.logo) s += `<path d="M172 128 L186 160 L200 128" stroke="${tr}" stroke-width="7" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`;
  if (o.grip) s += [[206, 356], [228, 362], [250, 366], [272, 367], [293, 363]].map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="${tr}"/>`).join("");
  s += `<path d="M150 40 L150 284" stroke="${l}" stroke-opacity=".7" stroke-width="2"/>`;
  return s;
}

function tool(k: "scissors" | "forceps" | "needle", m: string) {
  const dk = "#5d646c";
  const rings = `<circle cx="164" cy="336" r="27" fill="none" stroke="url(#${m})" stroke-width="11"/><circle cx="236" cy="336" r="27" fill="none" stroke="url(#${m})" stroke-width="11"/><path d="M168 310 L194 214 L206 216 L183 313 Z M232 310 L206 214 L194 216 L217 313 Z" fill="url(#${m})"/>`;
  if (k === "scissors") return `<g transform="rotate(-28 200 220)">${rings}<path d="M192 220 L181 66 Q183 46 191 40 L207 214 Z" fill="url(#${m})"/><path d="M208 220 L219 66 Q217 46 209 40 L193 214 Z" fill="url(#${m})"/><path d="M200 46 L201 214" stroke="${dk}" stroke-opacity=".5" stroke-width="1.2"/><circle cx="200" cy="216" r="8" fill="${dk}"/><circle cx="200" cy="216" r="8" fill="none" stroke="#e8ebee" stroke-width="2"/></g>`;
  if (k === "needle") {
    let h = "";
    for (let y = 140; y < 206; y += 9) h += `M194 ${y} L206 ${y + 9} M206 ${y} L194 ${y + 9} `;
    return `<g transform="rotate(-28 200 220)">${rings}<path d="M193 220 L190 132 Q200 110 210 132 L207 220 Z" fill="url(#${m})"/><path d="${h}" stroke="${dk}" stroke-width="1.2" opacity=".7"/><path d="M182 292 l5 -7 l5 7 l5 -7 l5 7 l5 -7 l5 7" stroke="${dk}" stroke-width="2.2" fill="none"/><circle cx="200" cy="218" r="8" fill="${dk}"/><circle cx="200" cy="218" r="8" fill="none" stroke="#e8ebee" stroke-width="2"/></g>`;
  }
  let sr = "";
  for (let y = 150; y < 236; y += 9) {
    const a = ((y - 48) * 22) / 302;
    sr += `M${(199 - a - 6).toFixed(1)} ${y} L${(199 - a + 5).toFixed(1)} ${y} M${(201 + a - 5).toFixed(1)} ${y} L${(201 + a + 6).toFixed(1)} ${y} `;
  }
  return `<g transform="rotate(24 200 210)"><path d="M196 48 L168 342 Q168 354 178 354 L186 354 L204 52 Z" fill="url(#${m})"/><path d="M204 48 L232 342 Q232 354 222 354 L214 354 L196 52 Z" fill="url(#${m})"/><path d="M188 30 Q200 16 212 30 L212 58 L188 58 Z" fill="url(#${m})"/><path d="${sr}" stroke="${dk}" stroke-width="1.6" opacity=".7"/><path d="M174 346 l4 -8 l4 8 M218 346 l4 -8 l4 8" stroke="${dk}" stroke-width="1.6" fill="none"/></g>`;
}

export type ArtOptions = { label: string; id: string; techPack?: boolean };

export function drawSvg(drawing: Drawing, colour: string, { label, id, techPack }: ArtOptions) {
  const col = safeHex(colour);
  const g = "g" + id.replace(/[^a-zA-Z0-9_-]/g, ""), m = g + "m";
  let s = "", sy = 400, rx = 118;
  if (drawing.t === "top") s = top({ ...drawing, c: col }, g);
  else if (drawing.t === "set") {
    s = `<g transform="translate(146 132) scale(.66)">${pants({ ...drawing.b, c: col }, g)}</g><g transform="translate(26 30) scale(.66)">${top({ ...drawing.a, c: col }, g)}</g>`;
    sy = 414; rx = 130;
  } else if (drawing.t === "moto") {
    const ar = lum(col) > 0.5 ? "#151515" : "#efefeb", st = col === "#2433ff" ? "#f1f1ee" : "#2433ff";
    s = `<g transform="translate(60 124) scale(.7)">${pants({ c: col, armour: ar, stripe: st }, g)}</g><g transform="translate(60 16) scale(.7)">${top({ c: col, neck: "stand", zip: true, rib: false, hem: false, armour: ar, stripe: st }, g)}</g>`;
    sy = 422; rx = 92;
  } else if (drawing.t === "socks") {
    s = `<g transform="translate(34 -6)">${sock(shade(col, -0.08), drawing, g)}</g><g transform="translate(-30 30)">${sock(col, drawing, g)}</g>`;
    sy = 414; rx = 132;
  } else {
    s = tool(drawing.k, m); sy = 404; rx = 96;
  }
  const defs = `<defs><linearGradient id="${g}" x1="60" x2="340" y1="0" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".46" stop-color="#fff" stop-opacity="0"/><stop offset=".54" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".3"/></linearGradient><linearGradient id="${m}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(col, 0.72)}"/><stop offset="1" stop-color="${shade(col, -0.45)}"/></linearGradient></defs>`;
  if (techPack) {
    const dims = `<g stroke="var(--acc)" stroke-width="1.6" fill="none"><path d="M132 410 L268 410 M132 404 L132 416 M268 404 L268 416"/><path d="M352 86 L352 378 M346 86 L358 86 M346 378 L358 378"/><path d="M40 98 L62 330 M34 98 L46 98 M56 330 L68 330"/></g><g style="fill:var(--acc);font-family:var(--body)" font-size="15" font-weight="600"><text x="200" y="432" text-anchor="middle">Chest width</text><text x="364" y="236" transform="rotate(90 364 236)" text-anchor="middle">Body length</text><text x="30" y="214" transform="rotate(-84 30 214)" text-anchor="middle">Sleeve</text></g>`;
    return `<svg viewBox="0 0 400 444" role="img" aria-label="${esc(label)}">${defs}${s}${dims}</svg>`;
  }
  return `<svg viewBox="0 0 400 440" role="img" aria-label="${esc(label)}">${defs}<ellipse cx="200" cy="${sy}" rx="${rx}" ry="10" fill="#000" opacity=".16"/>${s}</svg>`;
}
