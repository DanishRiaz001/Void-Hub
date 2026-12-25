"use client";
import Link from "next/link";
import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { DRAFT_KEY, useEnquiry } from "./Enquiry";
import { Icon } from "./Icon";
import { LINES } from "@/lib/data";
import {
  BUYER_TYPES, COUNTRIES, CUSTOMISE, FILE_TYPES, MAX_FILES, MAX_FILE_MB, NEEDS, QUANTITIES, TIMINGS,
  type EnquiryResult,
} from "@/lib/enquiry";
import type { LineId } from "@/lib/types";

type Draft = {
  step: number;
  need: (typeof NEEDS)[number];
  lines: LineId[];
  quantity: string;
  customise: string[];
  timing: string;
  targetPrice: string;
  notes: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  country: string;
  buyerType: string;
  website: string;
  marketing: boolean;
};

const EMPTY: Draft = {
  step: 0, need: "Both", lines: [], quantity: "", customise: [], timing: "", targetPrice: "", notes: "",
  name: "", company: "", email: "", phone: "", country: "", buyerType: "", website: "", marketing: false,
};

const REQUIRED: { id: "name" | "company" | "email" | "country"; ok: (d: Draft) => boolean; msg: string }[] = [
  { id: "name", ok: (d) => !!d.name.trim(), msg: "Please add your name." },
  { id: "company", ok: (d) => !!d.company.trim(), msg: "Please add your brand or company." },
  { id: "email", ok: (d) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email.trim()), msg: "Please add an email we can reply to." },
  { id: "country", ok: (d) => !!d.country, msg: "Please choose your country." },
];

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const TURNSTILE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
const CAN_UPLOAD = !!(SUPABASE_URL && SUPABASE_KEY);

function readDraft(): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}");
    if (!d || typeof d !== "object") return EMPTY;
    const out = { ...EMPTY, ...d };
    out.step = [0, 1, 2].includes(out.step) ? out.step : 0;
    if (!NEEDS.includes(out.need)) out.need = "Both";
    out.lines = Array.isArray(out.lines) ? out.lines.filter((l: string) => LINES.some((x) => x.id === l)) : [];
    out.customise = Array.isArray(out.customise) ? out.customise.filter((c: string) => (CUSTOMISE as readonly string[]).includes(c)) : [];
    return out;
  } catch {
    return EMPTY;
  }
}

const safeName = (n: string) => n.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/^_+|_+$/g, "").slice(-120) || "file";

type Done = { first: string; styles: string[]; reference: string | null };

export function QuoteForm({ replyHours }: { replyHours: number | null }) {
  const { items, remove, clear } = useEnquiry();
  const [d, setD] = useState<Draft>(EMPTY);
  const [files, setFiles] = useState<File[]>([]);
  const [fileNote, setFileNote] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "error">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [over, setOver] = useState(false);
  const loaded = useRef(false);
  const started = useRef(0);
  const wrap = useRef<HTMLDivElement>(null);
  const trap = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setD(readDraft());
    loaded.current = true;
    started.current = Date.now();
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch {}
  }, [d]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setD((cur) => ({ ...cur, [k]: v }));
    if (errors[k as string]) setErrors((e) => { const n = { ...e }; delete n[k as string]; return n; });
  };
  const toggleIn = (k: "lines" | "customise", v: string) =>
    setD((cur) => {
      const list = cur[k] as string[];
      return { ...cur, [k]: list.includes(v) ? list.filter((x) => x !== v) : [...list, v] };
    });

  const go = (step: number) => {
    setD((cur) => ({ ...cur, step }));
    requestAnimationFrame(() => wrap.current?.scrollIntoView({ block: "start" }));
  };

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    const skipped: string[] = [];
    for (const f of Array.from(list)) {
      if (next.length >= MAX_FILES) { skipped.push(`${f.name} (only ${MAX_FILES} files)`); continue; }
      if (f.size > MAX_FILE_MB * 1048576) { skipped.push(`${f.name} (over ${MAX_FILE_MB} MB)`); continue; }
      if (f.type && !FILE_TYPES.includes(f.type)) { skipped.push(`${f.name} (file type not accepted)`); continue; }
      if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    setFiles(next);
    setFileNote(skipped.length ? `Not added: ${skipped.join(", ")}.` : null);
  }

  async function upload(uploadId: string) {
    const out: { path: string; name: string; size: number }[] = [];
    for (const f of files) {
      const path = `enquiries/${uploadId}/${out.length + 1}-${safeName(f.name)}`;
      if (CAN_UPLOAD) {
        const res = await fetch(`${SUPABASE_URL}/storage/v1/object/enquiry-uploads/${path}`, {
          method: "POST",
          headers: { apikey: SUPABASE_KEY!, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": f.type || "application/octet-stream", "x-upsert": "false" },
          body: f,
        });
        if (!res.ok) throw new Error(`upload:${f.name}`);
      }
      out.push({ path: CAN_UPLOAD ? path : "", name: f.name, size: f.size });
    }
    return out;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (d.step !== 2) return go(d.step + 1);
    const bad = REQUIRED.filter((r) => !r.ok(d));
    if (bad.length) {
      setErrors(Object.fromEntries(bad.map((b) => [b.id, b.msg])));
      document.getElementById(bad[0].id)?.focus();
      return;
    }
    setStatus("sending");
    setProblem(null);
    try {
      const uploadId = crypto.randomUUID();
      const uploaded = files.length ? await upload(uploadId) : [];
      const turnstile = (document.querySelector('[name="cf-turnstile-response"]') as HTMLInputElement | null)?.value;
      const body = {
        kind: "quote",
        need: d.need, lines: d.lines, quantity: d.quantity || undefined,
        styles: items.map((i) => ({ slug: i.slug, name: i.name })),
        customise: d.customise, timing: d.timing || undefined, targetPrice: d.targetPrice, notes: d.notes,
        uploadId: uploaded.length ? uploadId : undefined, files: uploaded,
        name: d.name, company: d.company, email: d.email.trim(), phone: d.phone, country: d.country,
        buyerType: d.buyerType || undefined, website: d.website, marketing: d.marketing,
        page: location.pathname, turnstile, trap: trap.current?.value || undefined, startedAt: started.current,
      };
      const res = await fetch("/api/enquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const r = (await res.json().catch(() => null)) as EnquiryResult | null;
      if (!r || !r.ok) {
        if (r && !r.ok && r.errors) setErrors(r.errors);
        setProblem(r && !r.ok ? r.message : "Something went wrong on our side. Your details are still here: please try again.");
        setStatus("error");
        return;
      }
      setDone({ first: d.name.trim().split(/\s+/)[0], styles: items.map((i) => i.name), reference: r.saved ? r.reference : null });
      clear();
      setFiles([]);
      setD(EMPTY);
      setStatus("idle");
      scrollTo(0, 0);
    } catch (err) {
      setStatus("error");
      setProblem(String(err).includes("upload:")
        ? "A file could not be uploaded. Remove it, or send it by email after this request, and try again."
        : "We could not reach the server. Check your connection and try again. Your details are still here.");
    }
  }

  if (done) {
    const saved = done.reference !== null;
    return (
      <div className="done-card" role="status">
        <span className="tick"><Icon name="check" /></span>
        <h2>{saved ? `Thanks, ${done.first}. Your request is in.` : `Thanks, ${done.first}. The form works.`}</h2>
        {saved ? (
          <p className="lead" style={{ color: "inherit" }}>
            {done.styles.length ? `Styles: ${done.styles.join(", ")}. ` : ""}
            {replyHours ? `We reply within ${replyHours} hours on working days` : "We reply as soon as we can"} with a unit price, a sample cost and a lead time. Your reference is <b>{done.reference}</b>.
          </p>
        ) : (
          <p className="lead" style={{ color: "inherit" }}>
            Test mode: this site is not connected to VOID HUB yet, so nothing was saved or sent. Once it is connected, requests arrive in VOID HUB as new leads.
          </p>
        )}
        <div className="btns">
          <button type="button" className="btn b2" onClick={() => { setDone(null); requestAnimationFrame(() => wrap.current?.scrollIntoView({ block: "start" })); }}>Start a new request</button>
          <Link className="btn b1" href="/catalogue">Back to the catalogue</Link>
        </div>
      </div>
    );
  }

  const err = (id: string) => errors[id] ? <span className="err" id={`e-${id}`}>{errors[id]}</span> : null;
  const inv = (id: string) => (errors[id] ? { "aria-invalid": true as const, "aria-describedby": `e-${id}` } : {});

  return (
    <div ref={wrap}>
      <ol className="stepper">
        {["What you need", "Your order", "About you"].map((s, i) => (
          <li key={s} className={i === d.step ? "on" : i < d.step ? "done" : ""} aria-current={i === d.step ? "step" : undefined}>{s}</li>
        ))}
      </ol>
      <form onSubmit={submit} noValidate>
        <input ref={trap} className="trap" type="text" name="company_url" tabIndex={-1} autoComplete="off" aria-hidden="true" />

        <fieldset hidden={d.step !== 0}>
          <legend>What do you need?</legend>
          <div className="f"><span className="lbl" id="l-need">I want</span>
            <div className="opts2" role="radiogroup" aria-labelledby="l-need">
              {([["Samples first", "Feel the fabric and check the fit"], ["A bulk price", "For an order you are planning"], ["Both", "A price now, a sample to approve"]] as const).map(([v, s]) => (
                <label className="opt big" key={v}><span className="t"><input type="radio" name="need" checked={d.need === v} onChange={() => set("need", v)} />{v}</span><small>{s}</small></label>
              ))}
            </div>
          </div>
          <div className="f"><span className="lbl" id="l-lines">Product lines</span><span className="hint">Choose all that apply.</span>
            <div className="opts2" role="group" aria-labelledby="l-lines">
              {LINES.map((l) => (
                <label className="opt" key={l.id}><input type="checkbox" checked={d.lines.includes(l.id)} onChange={() => toggleIn("lines", l.id)} />{l.name}</label>
              ))}
            </div>
          </div>
          <div className="f"><label htmlFor="qty">Quantity per style</label>
            <select id="qty" value={d.quantity} onChange={(e) => set("quantity", e.target.value)}>
              <option value="">Choose a range</option>
              {QUANTITIES.map((q) => <option key={q}>{q}</option>)}
            </select>
          </div>
        </fieldset>

        <fieldset hidden={d.step !== 1}>
          <legend>Tell us about your order</legend>
          <div className="f"><span className="lbl">Styles in your enquiry list</span>
            <div className="picked">
              {items.length ? items.map((i) => (
                <span className="pchip" key={i.slug}>{i.name}<button type="button" aria-label={`Remove ${i.name}`} onClick={() => remove(i.slug)}><Icon name="x" /></button></span>
              )) : <span className="mute small">No styles yet. That is fine: describe what you need below.</span>}
            </div>
            <Link className="link" href="/catalogue">Add styles from the catalogue <Icon name="plus" /></Link>
          </div>
          <div className="f"><span className="lbl" id="l-cus">Make it yours</span>
            <div className="opts2" role="group" aria-labelledby="l-cus">
              {CUSTOMISE.map((c) => <label className="opt" key={c}><input type="checkbox" checked={d.customise.includes(c)} onChange={() => toggleIn("customise", c)} />{c}</label>)}
            </div>
          </div>
          <div className="row2">
            <div className="f"><label htmlFor="when">When do you need it?</label>
              <select id="when" value={d.timing} onChange={(e) => set("timing", e.target.value)}>
                <option value="">Choose a time</option>
                {TIMINGS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="f"><label htmlFor="target">Target price per piece <span className="mute">(optional)</span></label>
              <input type="text" id="target" value={d.targetPrice} onChange={(e) => set("targetPrice", e.target.value)} placeholder="For example 14 USD" autoComplete="off" maxLength={60} />
            </div>
          </div>
          <div className="f"><label htmlFor="notes">Anything else we should know?</label>
            <textarea id="notes" value={d.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Fabric, colours, sizes, where your logo goes, delivery address" maxLength={4000} />
          </div>
          <div className="f"><span className="lbl">Tech pack, artwork or photos <span className="mute">(optional)</span></span>
            <label className={"drop" + (over ? " over" : "")} htmlFor="files"
              onDragEnter={(e) => { e.preventDefault(); setOver(true); }} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={(e) => { e.preventDefault(); setOver(false); }} onDrop={(e) => { e.preventDefault(); setOver(false); addFiles(e.dataTransfer.files); }}>
              <Icon name="upload" /><span><b>Choose files</b> or drop them here</span>
              <span className="hint">PDF, AI, PNG or JPG, up to {MAX_FILE_MB} MB each, {MAX_FILES} files at most</span>
            </label>
            <input type="file" id="files" multiple className="sr" accept=".pdf,.ai,.eps,.png,.jpg,.jpeg,.webp,.zip" onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            {fileNote && <p className="small err">{fileNote}</p>}
            <ul className="files">
              {files.map((f) => (
                <li key={f.name + f.size}><Icon name="file" />{f.name} <span className="mute">{(f.size / 1048576).toFixed(1)} MB</span>
                  <button type="button" className="iconbtn" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => cur.filter((x) => x !== f))}><Icon name="x" /></button>
                </li>
              ))}
            </ul>
          </div>
        </fieldset>

        <fieldset hidden={d.step !== 2}>
          <legend>About you</legend>
          <div className="row2">
            <div className="f"><label htmlFor="name">Your name</label><input type="text" id="name" value={d.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" required maxLength={120} {...inv("name")} />{err("name")}</div>
            <div className="f"><label htmlFor="company">Brand or company</label><input type="text" id="company" value={d.company} onChange={(e) => set("company", e.target.value)} autoComplete="organization" required maxLength={160} {...inv("company")} />{err("company")}</div>
          </div>
          <div className="row2">
            <div className="f"><label htmlFor="email">Work email</label><input type="email" id="email" value={d.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" required maxLength={200} {...inv("email")} />{err("email")}</div>
            <div className="f"><label htmlFor="phone">WhatsApp or phone <span className="mute">(optional)</span></label><input type="tel" id="phone" value={d.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" placeholder="With country code" maxLength={40} /></div>
          </div>
          <div className="row2">
            <div className="f"><label htmlFor="country">Country</label>
              <select id="country" value={d.country} onChange={(e) => set("country", e.target.value)} required {...inv("country")}>
                <option value="">Choose your country</option>
                {COUNTRIES.map((c) => <option key={c}>{c}</option>)}
              </select>{err("country")}
            </div>
            <div className="f"><label htmlFor="btype">You are a</label>
              <select id="btype" value={d.buyerType} onChange={(e) => set("buyerType", e.target.value)}>
                <option value="">Choose one</option>
                {BUYER_TYPES.map((b) => <option key={b}>{b}</option>)}
              </select>
            </div>
          </div>
          <div className="f"><label htmlFor="site">Website or Instagram <span className="mute">(optional)</span></label><input type="text" id="site" value={d.website} onChange={(e) => set("website", e.target.value)} autoComplete="url" placeholder="So we can see your brand" maxLength={200} /></div>
          <label className="check"><input type="checkbox" checked={d.marketing} onChange={(e) => set("marketing", e.target.checked)} /><span>Send me new fabrics and styles now and then. You can stop this any time.</span></label>
          <p className="small mute">We use your details only to answer this enquiry. Read our <Link href="/privacy">privacy notice</Link>.</p>
          {TURNSTILE_KEY && (
            <>
              <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="lazyOnload" />
              <div className="cf-turnstile" data-sitekey={TURNSTILE_KEY} data-theme="auto" />
            </>
          )}
        </fieldset>

        {problem && <p className="fmsg bad" role="alert"><Icon name="x" />{problem}</p>}

        <div className="navrow">
          {d.step > 0 ? <button type="button" className="btn b2" onClick={() => go(d.step - 1)}>Back</button> : <span />}
          {d.step < 2
            ? <button type="button" className="btn b1" onClick={() => go(d.step + 1)}>Continue</button>
            : <button type="submit" className="btn b1" disabled={status === "sending"}>{status === "sending" ? (files.length ? "Uploading files…" : "Sending…") : "Send my request"}</button>}
        </div>
      </form>
    </div>
  );
}
