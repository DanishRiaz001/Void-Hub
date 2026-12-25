import Link from "next/link";
import { Art } from "./Art";
import { AddButton } from "./Enquiry";
import { Icon } from "./Icon";
import { Fact, Ph } from "./Ph";
import { SITE } from "@/content/site";
import { LINES, lineName, type Step } from "@/lib/data";
import { termsFor } from "@/lib/terms";
import type { Certificate, Product } from "@/lib/types";

const plural = (n: number | string, one: string, many: string) => `${n} ${Number(n) === 1 ? one : many}`;
export const days = (v: number | string) => plural(v, "day", "days");
export const weeks = (v: number | string) => plural(v, "week", "weeks");
export const pieces = (v: number | string) => `${Number(v).toLocaleString("en-GB")} pieces`;

function stepWhen(s: Step) {
  if (!s.when) return null;
  if (s.when.text) return s.when.text;
  switch (s.when.days) {
    case "quote": return <Fact v={SITE.quoteDays} ph="Days" format={days} fallback="A few days" />;
    case "sample": return <Fact v={SITE.sampleDays} ph="Days" format={days} fallback="Agreed with you" />;
    case "bulk": return <Fact v={SITE.bulkWeeks} ph="Weeks" format={weeks} fallback="Agreed with you" />;
    case "ship": return <Fact v={SITE.shipDays} ph="Days" format={days} fallback="Air or sea" />;
  }
}

export function Steps({ list, n }: { list: Step[]; n?: number }) {
  return (
    <ol className="steps" style={n ? ({ "--n": n } as React.CSSProperties) : undefined}>
      {list.map((s) => (
        <li className="step" key={s.name}>
          <h3>{s.name}</h3>
          <p>{s.what}</p>
          {s.when && <p className="when"><Icon name="arrow" />{stepWhen(s)}</p>}
          {s.check && <p className="chk"><b>We check:</b> {s.check}</p>}
        </li>
      ))}
    </ol>
  );
}

export function CertCard({ c }: { c: Certificate }) {
  return (
    <article className="cert">
      <div className="ttl">
        <Icon name="shield" />
        <div><h3>{c.name}</h3><p className="who-for">{c.forWhom}</p></div>
      </div>
      <p className="mute small">{c.what}</p>
      <dl>
        <div><dt>Certificate no.</dt><dd><Fact v={c.number} ph="Add number" /></dd></div>
        <div><dt>Valid until</dt><dd><Fact v={c.validUntil} ph="Add date" format={(d) => new Date(String(d)).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })} /></dd></div>
        <div><dt>Check it</dt><dd>{c.verifyUrl ? <a href={c.verifyUrl} rel="noopener" target="_blank">{c.issuer ?? "Issuer database"}</a> : <Fact v={null} ph="Issuer link" fallback="Ask us" />}</dd></div>
      </dl>
    </article>
  );
}

export function Certs({ list }: { list: Certificate[] }) {
  if (!list.length) return <p className="mute">Certificates are listed here once they are issued. Ask us for test reports in the meantime.</p>;
  return <div className="certs">{list.map((c) => <CertCard c={c} key={c.name} />)}</div>;
}

export function ProductCard({ p }: { p: Product }) {
  const t = termsFor(p);
  return (
    <article className="card">
      <Link className="art" href={`/products/${p.slug}`} tabIndex={-1} aria-hidden="true">
        <Art drawing={p.drawing} colour={p.colours[0]} photo={p.photos[0]} name={p.name} />
      </Link>
      <div className="body">
        <span className="cat">{lineName(p.line)}</span>
        <h3><Link href={`/products/${p.slug}`}>{p.name}</Link></h3>
        <p>{p.summary}</p>
        <span className="moq">Minimum order <Fact v={t.moq} ph="Your MOQ" format={pieces} /></span>
        <div className="row"><AddButton item={{ slug: p.slug, name: p.name, line: p.line }} /></div>
      </div>
    </article>
  );
}

export function NotListed() {
  return (
    <article className="mine">
      <Icon name="ruler" />
      <h3>Not in the catalogue?</h3>
      <p className="mute">We make to your own design from a tech pack, a reference garment or a photo.</p>
      <Link className="btn b2 sm" href="/private-label">How private label works</Link>
    </article>
  );
}

export function Slot({ icon = "camera", children, src, className = "slot" }: { icon?: "camera" | "video" | "pin"; children: React.ReactNode; src?: string | null; className?: string }) {
  if (src) {
    if (/\.(mp4|webm)$/i.test(src)) return <video className={className + " media"} src={src} muted loop playsInline autoPlay controls preload="metadata" />;
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={className + " media"} src={src} alt={typeof children === "string" ? children : ""} loading="lazy" />;
  }
  if (SITE.ready) return null;
  return <div className={className}><Icon name={icon} />{children}</div>;
}

export function Footer() {
  return (
    <footer className="band dk">
      <div className="in">
        <div className="fgrid">
          <div className="sec" style={{ gap: 12 }}>
            <p style={{ fontSize: 18, maxWidth: "34ch" }}>Private label clothing, socks, uniforms, motorbike suits and medical tools, made in Pakistan.</p>
            <p className="mute small">Language: English. German, Swedish, Danish and Norwegian planned.</p>
          </div>
          <div><h3>Products</h3><ul>{LINES.map((l) => <li key={l.id}><Link href={`/catalogue/${l.id}`}>{l.name}</Link></li>)}</ul></div>
          <div><h3>For buyers</h3><ul>
            <li><Link href="/samples">Samples and quote</Link></li>
            <li><Link href="/private-label">Private label process</Link></li>
            <li><Link href="/private-label#terms">Minimum orders and lead times</Link></li>
            <li><Link href="/factory#certificates">Certificates</Link></li>
          </ul></div>
          <div><h3>Company</h3><ul>
            <li><Link href="/factory">The factory</Link></li>
            <li><Link href="/contact">Contact</Link></li>
            <li><Link href="/privacy">Privacy notice</Link></li>
          </ul></div>
        </div>
        <div className="fbig" aria-hidden="true">VOID SUPPLY CO.</div>
        <div className="fbase">
          <span>© {new Date().getFullYear()} {SITE.legalName ?? SITE.name} {!SITE.legalName && !SITE.ready && <Ph>Legal company name</Ph>}</span>
          <span><Link href="/privacy">Privacy notice</Link></span>
        </div>
      </div>
    </footer>
  );
}

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
