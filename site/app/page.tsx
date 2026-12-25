import Link from "next/link";
import { Art } from "@/components/Art";
import { Certs, JsonLd, Slot, Steps, days, pieces, weeks } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { ConfirmMark, Fact, showClaim } from "@/components/Ph";
import { HeroArt } from "@/components/Swatches";
import { SITE, siteUrl, whatsappLink } from "@/content/site";
import { getCatalogue } from "@/lib/catalogue";
import { LINES, STEPS } from "@/lib/data";
import { visibleCertificates } from "@/lib/terms";
import type { LineId } from "@/lib/types";

export const metadata = { alternates: { canonical: "/" } };

const TILES: { line: LineId; colour: string; cls: string }[] = [
  { line: "clothing", colour: "#e9e4da", cls: "cob" },
  { line: "teamwear", colour: "#2433ff", cls: "f-art" },
  { line: "hosiery", colour: "#f1f1ee", cls: "f-sand" },
  { line: "moto", colour: "#f1f1ee", cls: "f-graph" },
  { line: "medical", colour: "#b4bac1", cls: "f-art" },
];

export default async function Home() {
  const { products, certificates } = await getCatalogue();
  const hero = products.find((p) => p.slug === "heavyweight-hoodie") ?? products.find((p) => p.line === "clothing");
  const certs = visibleCertificates(certificates);
  const wa = whatsappLink("Hello, I would like to ask about samples.");
  const org = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE.legalName ?? SITE.name,
    alternateName: SITE.name,
    url: siteUrl(),
    description: "Private label manufacturer of clothing, hosiery, uniforms, motorbike suits and medical tools in Pakistan.",
    ...(SITE.email ? { email: SITE.email } : {}),
    ...(SITE.founded ? { foundingDate: String(SITE.founded) } : {}),
    ...(SITE.address ? { address: { "@type": "PostalAddress", streetAddress: SITE.address, addressCountry: "PK" } } : {}),
  };

  return (
    <>
      <JsonLd data={org} />
      <div className="hero">
        <div className="txt">
          <h1>Hoodies, tracksuits and teamwear, made under your label</h1>
          <p className="lead">We cut, sew, print and pack clothing, socks, uniforms, motorbike suits and medical tools in Pakistan for boutiques and brands in North America, the UK and Scandinavia.</p>
          <div className="btns"><Link className="btn b1" href="/samples">Request a sample</Link><Link className="btn b2" href="/catalogue">Browse the catalogue</Link></div>
          <dl className="facts">
            <div><dt>Minimum order</dt><dd><Fact v={SITE.moq} ph="Your MOQ" format={pieces} /> per style</dd></div>
            <div><dt>Sample ready in</dt><dd><Fact v={SITE.sampleDays} ph="Days" format={days} /></dd></div>
            <div><dt>First reply within</dt><dd><Fact v={SITE.replyHours} ph="Hours" format={(h) => `${h} hours`} fallback="one working day" /></dd></div>
          </dl>
        </div>
        <div className="hpanel cob">
          <div className="wm" aria-hidden="true">VOID</div>
          {hero && <HeroArt drawing={hero.drawing} name={hero.name} />}
          <p className="note">Drawn preview of the heavyweight hoodie. Photos replace it.</p>
        </div>
      </div>

      <div className="band">
        <div className="in">
          <div className="head"><h2>Five product lines, one factory to deal with</h2><p className="lead">Start from one of our base styles or send your own design. Every line can carry your label and packaging.</p></div>
          <div className="bento">
            {TILES.map((t) => {
              const line = LINES.find((l) => l.id === t.line)!;
              const list = products.filter((p) => p.line === t.line);
              const p = list[0];
              return (
                <Link className={`tile ${t.cls}`} href={`/catalogue/${t.line}`} key={t.line}>
                  <div className="t">
                    <div><h3>{line.name}</h3><p>{line.blurb}. {list.length} base {list.length === 1 ? "style" : "styles"}.</p></div>
                    <span className="go" aria-hidden="true"><Icon name="arrow" /></span>
                  </div>
                  <div className="art">{p && <Art drawing={p.drawing} colour={p.colours.includes(t.colour) ? t.colour : p.colours[0]} photo={p.photos[0]} name={p.name} />}</div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>Built for four kinds of buyer</h2><p className="lead">Tell us which one you are on the quote form and we answer the questions that matter to you first.</p></div>
          <div className="who">
            <article><Icon name="shop" /><h3>Boutiques</h3><ul><li>A few styles in small runs</li><li>Mixed sizes in one order</li><li>Hang tags and shop-ready packing</li></ul></article>
            <article><Icon name="shirt" /><h3>Streetwear brands</h3><ul><li>Your tech pack, a photo or a mood board</li><li>Heavy fleece, washes and prints</li><li>Your neck labels and polybags</li></ul></article>
            <article><Icon name="ball" /><h3>Teamwear and clubs</h3><ul><li>Kits with crests, names and numbers</li><li>Training wear and socks to match</li><li>Top-up orders through the season</li></ul></article>
            <article><Icon name="case" /><h3>Uniform buyers</h3><ul><li>The same shade and fit every run</li><li>Logo position and size you choose</li><li>Packed by person, team or site</li></ul></article>
          </div>
        </div>
      </div>

      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>Six steps from your idea to boxes at your door</h2><p className="lead">Each step says what we check, so you always know where your order is.</p></div>
          <Steps list={STEPS} />
          <p style={{ marginTop: 24 }}><Link className="link" href="/private-label">See the full private label process <Icon name="arrow" /></Link></p>
        </div>
      </div>

      <div className="band dk">
        <div className="in">
          <div className="head"><h2>The numbers buyers ask first, on the first page</h2><p className="lead">No need to email to find out if we fit your order size or season.</p></div>
          <dl className="figs">
            <div className="fig"><dt>Minimum order</dt><dd><span className="big"><Fact v={SITE.moq} ph="Pieces" format={(v) => Number(v).toLocaleString("en-GB")} fallback="Ask" /></span><small>pieces per style, per colour</small></dd></div>
            <div className="fig"><dt>Sample time</dt><dd><span className="big"><Fact v={SITE.sampleDays} ph="Days" format={(v) => `${v} days`} fallback="Ask" /></span><small>from approved brief</small></dd></div>
            <div className="fig"><dt>Bulk production</dt><dd><span className="big"><Fact v={SITE.bulkWeeks} ph="Weeks" format={(v) => `${v} wks`} fallback="Ask" /></span><small>after sample sign-off</small></dd></div>
            <div className="fig"><dt>Shipping terms</dt><dd><span className="big"><Fact v={SITE.shipping} ph="FOB / DDP" fallback="Ask" /></span><small>air or sea freight</small></dd></div>
            <div className="fig"><dt>Payment</dt><dd><span className="big"><Fact v={SITE.payment} ph="Terms" fallback="Ask" /></span><small>deposit, then balance</small></dd></div>
          </dl>
        </div>
      </div>

      <div className="band">
        <div className="in">
          <div className="head"><h2>Proof you can check yourself</h2><p className="lead">Every certificate shows its number, its expiry date and a link to the issuer&apos;s own database. We list only what we hold today.</p></div>
          <Certs list={certs} />
          <dl className="facts2">
            <div><dt>Company registration</dt><dd><Fact v={SITE.registration} ph="Registration number" /></dd></div>
            <div><dt>Chamber of commerce member</dt><dd><Fact v={SITE.chamber} ph="Membership number" /></dd></div>
            {showClaim(SITE.inspectorsWelcome) && <div><dt>Third-party inspection</dt><dd>Your inspector is welcome<ConfirmMark ok={SITE.inspectorsWelcome} /></dd></div>}
          </dl>
          <div className="proof">
            <Slot src={SITE.media.cuttingPhoto}>Photo of your cutting table</Slot>
            <Slot src={SITE.media.stitchingPhoto}>Photo of your stitching line</Slot>
            <Slot icon="video" src={SITE.media.factoryVideo}>30-second factory video</Slot>
          </div>
        </div>
      </div>

      <div className="band cob">
        <div className="in ctab">
          <div className="sec"><h2>Send a tech pack, a sketch or a photo</h2><p style={{ fontSize: 18, maxWidth: "52ch" }}>We reply with a unit price, a sample cost and a lead time. You choose if you go ahead.</p></div>
          <div className="btns">
            <Link className="btn bw" href="/samples">Start a sample request</Link>
            {wa ? <a className="btn bo" href={wa} rel="noopener">Message on WhatsApp</a> : <Link className="btn bo" href="/contact">Other ways to reach us</Link>}
          </div>
        </div>
      </div>
    </>
  );
}
