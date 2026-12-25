import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd, ProductCard, days, pieces, weeks } from "@/components/Blocks";
import { AddButton, SampleLink } from "@/components/Enquiry";
import { Icon } from "@/components/Icon";
import { ConfirmMark, Fact, Ph, showClaim } from "@/components/Ph";
import { ProductStage } from "@/components/Swatches";
import { SITE, siteUrl } from "@/content/site";
import { getCatalogue, getProduct } from "@/lib/catalogue";
import { OPTION_NAMES, lineName } from "@/lib/data";
import { termsFor, visibleCertificates } from "@/lib/terms";

export async function generateStaticParams() {
  const { products } = await getCatalogue();
  return products.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const p = await getProduct((await params).slug);
  if (!p) return {};
  return {
    title: `${p.name}, private label | ${lineName(p.line)}`,
    description: `${p.summary} Made in Pakistan with your labels and packaging. Ask for a sample or a bulk price.`,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: { title: p.name, description: p.summary, images: p.photos.slice(0, 1) },
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { products, certificates } = await getCatalogue();
  const p = products.find((x) => x.slug === slug);
  if (!p) notFound();
  const t = termsFor(p);
  const related = products.filter((x) => x.line === p.line && x.slug !== p.slug).slice(0, 3);
  const certs = visibleCertificates(certificates, p.line);
  const item = { slug: p.slug, name: p.name, line: p.line };
  // Prices appear only for products where the price guide is switched on in VOID HUB.
  const showPrices = p.priceGuide.length > 0;
  const url = `${siteUrl()}/products/${p.slug}`;

  return (
    <section className="band" aria-labelledby="h-prod">
      <JsonLd data={{
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Product", name: p.name, description: p.summary, url, category: lineName(p.line),
            ...(p.photos.length ? { image: p.photos } : {}),
            manufacturer: { "@type": "Organization", name: SITE.legalName ?? SITE.name, url: siteUrl() },
            countryOfOrigin: "PK",
            additionalProperty: p.specs.map(([name, value]) => ({ "@type": "PropertyValue", name, value })),
          },
          {
            "@type": "BreadcrumbList", itemListElement: [
              { "@type": "ListItem", position: 1, name: "Catalogue", item: `${siteUrl()}/catalogue` },
              { "@type": "ListItem", position: 2, name: lineName(p.line), item: `${siteUrl()}/catalogue/${p.line}` },
              { "@type": "ListItem", position: 3, name: p.name, item: url },
            ],
          },
        ],
      }} />
      <div className="in">
        <nav className="crumbs" aria-label="Breadcrumb">
          <Link href="/catalogue">Catalogue</Link><span aria-hidden="true">/</span>
          <Link href={`/catalogue/${p.line}`}>{lineName(p.line)}</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{p.name}</span>
        </nav>
        <div className="pd">
          <ProductStage drawing={p.drawing} name={p.name} colours={p.colours} photos={p.photos} />
          <div className="pinfo">
            <Link className="cat" href={`/catalogue/${p.line}`}>{lineName(p.line)}</Link>
            <h1 id="h-prod">{p.name}</h1>
            <p className="lead">{p.summary}</p>
            <dl className="kv">
              <div><dt>Minimum order</dt><dd><Fact v={t.moq} ph="Pieces" format={pieces} /> per colour</dd></div>
              <div><dt>Sample ready in</dt><dd><Fact v={t.sampleDays} ph="Days" format={days} /></dd></div>
              <div><dt>Bulk production</dt><dd><Fact v={t.bulkWeeks} ph="Weeks" format={weeks} /></dd></div>
              <div><dt>Made in</dt><dd><Fact v={SITE.city} ph="City" fallback="Pakistan" format={(c) => `${c}, Pakistan`} />{!SITE.city && !SITE.ready && ", Pakistan"}</dd></div>
            </dl>
            <div className="btns"><AddButton item={item} big /><SampleLink item={item} /></div>

            {(showPrices || !SITE.ready) && (
              <div className="sec">
                <h3>Price guide</h3>
                <table className="tiers">
                  <thead><tr><th scope="col">Order size</th><th scope="col">Price per piece</th></tr></thead>
                  <tbody>
                    {showPrices
                      ? p.priceGuide.map((s) => <tr key={s.fromQty}><td>From {s.fromQty.toLocaleString("en-GB")} pieces</td><td>From {s.price}</td></tr>)
                      : ["MOQ", "Mid", "Large"].map((k) => <tr key={k}><td><Ph>{k}</Ph> pieces</td><td><Ph>From price</Ph></td></tr>)}
                  </tbody>
                </table>
                <p className="small mute">Prices depend on fabric, print and packing. Your quote confirms them.</p>
              </div>
            )}

            <div className="sec"><h3>Make it yours</h3>
              <ul className="opts">{p.options.map((k) => <li key={k}><Icon name={k} />{OPTION_NAMES[k]}</li>)}</ul>
            </div>

            <div className="sec"><h3>Specifications</h3>
              <table className="spec"><tbody>{p.specs.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody></table>
              {!SITE.ready && <p className="small mute">Typical specs as an example. Replace them with yours in VOID HUB.</p>}
            </div>

            {certs.length > 0 && (
              <div className="sec"><h3>Certificates for this product</h3>
                {certs.map((c) => (
                  <p key={c.name} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                    <Icon name="shield" /><b>{c.name}</b>
                    {c.verifyUrl ? <a href={c.verifyUrl} rel="noopener" target="_blank">{c.number ?? "Check"}</a> : <Fact v={c.number} ph="Add number" />}
                  </p>
                ))}
              </div>
            )}

            <div className="sec"><h3>Common questions</h3>
              <div className="faq">
                <details><summary>Can I mix colours and sizes in one order?</summary><p>Yes. The minimum is per colour, from <Fact v={t.moq} ph="Pieces" format={(v) => Number(v).toLocaleString("en-GB")} fallback="a set number of" /> pieces, and you split sizes any way you like inside it.</p></details>
                <details><summary>Do I need a tech pack?</summary><p>No. A photo, a sketch or a garment you post to us is enough to start. We draft the spec with you before the sample.</p></details>
                <details><summary>Is the sample cost taken off my order?</summary><p><Fact v={SITE.sampleCredited} ph="Your sample policy" fallback="Ask us: it depends on the order size." /></p></details>
                {showClaim(SITE.inspectorsWelcome) && <details><summary>Can my inspector check the goods before shipping?</summary><p>Yes, any inspection company you choose.<ConfirmMark ok={SITE.inspectorsWelcome} /></p></details>}
              </div>
            </div>
          </div>
        </div>
        {related.length > 0 && (
          <div className="sec" style={{ marginTop: "clamp(48px,6vw,88px)" }}>
            <h2>More {lineName(p.line).toLowerCase()}</h2>
            <div className="grid rel">{related.map((r) => <ProductCard p={r} key={r.slug} />)}</div>
          </div>
        )}
      </div>
    </section>
  );
}
