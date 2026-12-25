"use client";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icon";
import type { EnquiryResult } from "@/lib/enquiry";

const ZONES: [string, string][] = [
  ["New York", "America/New_York"], ["Toronto", "America/Toronto"], ["London", "Europe/London"],
  ["Stockholm", "Europe/Stockholm"], ["Oslo", "Europe/Oslo"], ["Copenhagen", "Europe/Copenhagen"],
];
const fmt = (z: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: z }).format(new Date());

export function PakistanTime() {
  const [t, setT] = useState("--:--");
  useEffect(() => {
    const tick = () => setT(fmt("Asia/Karachi"));
    tick();
    const i = setInterval(tick, 30000);
    return () => clearInterval(i);
  }, []);
  return <span className="t">{t}</span>;
}

export function BuyerClocks() {
  const [now, setNow] = useState<string[] | null>(null);
  useEffect(() => {
    const tick = () => setNow(ZONES.map((z) => fmt(z[1])));
    tick();
    const i = setInterval(tick, 30000);
    return () => clearInterval(i);
  }, []);
  return (
    <ul aria-label="Time where our buyers are">
      {ZONES.map((z, i) => <li key={z[0]}><span>{z[0]}</span><b>{now ? now[i] : "--:--"}</b></li>)}
    </ul>
  );
}

export function QuickMessage() {
  const [v, setV] = useState({ name: "", email: "", message: "" });
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const started = useRef(0);
  const trap = useRef<HTMLInputElement>(null);
  useEffect(() => { started.current = Date.now(); }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!v.name.trim()) errs.cname = "Please add your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) errs.cemail = "Please add an email we can reply to.";
    if (!v.message.trim()) errs.cmsg = "Please write a message.";
    setErrors(errs);
    if (Object.keys(errs).length) { document.getElementById(Object.keys(errs)[0])?.focus(); return; }
    setSending(true);
    setNote(null);
    try {
      const res = await fetch("/api/enquiry", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "message", name: v.name, email: v.email.trim(), message: v.message, page: location.pathname, trap: trap.current?.value || undefined, startedAt: started.current }),
      });
      const r = (await res.json().catch(() => null)) as EnquiryResult | null;
      if (r?.ok && r.saved) { setNote({ ok: true, text: `Thanks, ${v.name.trim().split(/\s+/)[0]}. Your message is in. Reference ${r.reference}.` }); setV({ name: "", email: "", message: "" }); }
      else if (r?.ok) { setNote({ ok: true, text: "Test mode: this site is not connected to VOID HUB yet, so nothing was saved or sent." }); }
      else setNote({ ok: false, text: r?.message ?? "Something went wrong. Please try again." });
    } catch {
      setNote({ ok: false, text: "We could not reach the server. Please try again." });
    } finally {
      setSending(false);
    }
  }

  const field = (id: "cname" | "cemail" | "cmsg", k: keyof typeof v) => ({
    id, value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setV({ ...v, [k]: e.target.value }),
    ...(errors[id] ? { "aria-invalid": true as const, "aria-describedby": `e-${id}` } : {}),
  });

  return (
    <form className="sec" noValidate onSubmit={send}>
      <h2>Send a quick message</h2>
      <input ref={trap} className="trap" type="text" name="company_url" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <div className="f"><label htmlFor="cname">Your name</label><input type="text" autoComplete="name" maxLength={120} {...field("cname", "name")} />{errors.cname && <span className="err" id="e-cname">{errors.cname}</span>}</div>
      <div className="f"><label htmlFor="cemail">Email</label><input type="email" autoComplete="email" maxLength={200} {...field("cemail", "email")} />{errors.cemail && <span className="err" id="e-cemail">{errors.cemail}</span>}</div>
      <div className="f"><label htmlFor="cmsg">Message</label><textarea maxLength={4000} {...field("cmsg", "message")} />{errors.cmsg && <span className="err" id="e-cmsg">{errors.cmsg}</span>}</div>
      <div><button className="btn b1" type="submit" disabled={sending}>{sending ? "Sending…" : "Send message"}</button></div>
      <div role="status">{note && <p className={"fmsg" + (note.ok ? "" : " bad")}><Icon name={note.ok ? "check" : "x"} />{note.text}</p>}</div>
    </form>
  );
}
