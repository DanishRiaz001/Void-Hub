import type { Metadata } from "next";
import Link from "next/link";
import { Art } from "@/components/Art";
import { Steps, days, pieces, weeks } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { ConfirmMark, Fact, showClaim } from "@/components/Ph";
import { SITE } from "@/content/site";
import { getCatalogue } from "@/lib/catalogue";
import { LINES, OPTION_NAMES, STEPS } from "@/lib/data";
import { lineTerms } from "@/lib/terms";
import type { OptionKey } from "@/lib/types";

export const metadata: Metadata = {
  title: "Private label clothing manufacturer: how it works",
  description: "From tech pack or photo to sample to bulk order with your labels, tags and packing. Minimum orders and lead times by product line.",
  alternates: { canonical: "/private-label" },
};

const OPTS: OptionKey[] = ["label", "print", "thread", "drop", "ruler", "fabric", "num", "box"];

export default async function PrivateLabel() {
  const { products } = await getCatalogue();
  const hoodie = products.find((p) => p.slug === "heavyweight-hoodie") ?? products.find((p) => p.drawing.t === "top");
  return (
    <>
      <div className="band">
        <div className="in tp">
          <div className="sec">
            <h1>Private label, from your idea to boxes at your door</h1>
            <p className="lead">Send a full tech pack, or just a photo and the quantities. We turn it into a sample, then into a bulk order with your labels, tags and packing.</p>
            <div className="btns"><Link className="btn b1" href="/samples">Start with a sample</Link><Link className="btn b2" href="/catalogue">Pick a base style</Link></div>
          </div>
          <div className="sheet" aria-label="Tech pack drawing">
            <div className="hd"><span>Tech pack</span><span>Heavyweight hoodie, front</span></div>
            {hoodie && <Art drawing={hoodie.drawing} colour="#e9e4da" name={hoodie.name} label="Tech pack drawing of a hoodie with measurement lines" techPack />}
          </div>
        </div>
      </div>

      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>The six steps, with what we check at each one</h2></div>
          <Steps list={STEPS} />
        </div>
      </div>

      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>What you can change</h2><p className="lead">Everything that makes the garment yours. Ask if you need something not listed here.</p></div>
          <ul className="opts wide">{OPTS.map((k) => <li key={k}><Icon name={k} />{OPTION_NAMES[k]}</li>)}</ul>
        </div>
      </div>

      <div className="band" style={{ paddingTop: 0 }} id="terms">
        <div className="in">
          <div className="head"><h2>Minimum orders and lead times by product line</h2><p className="lead">Minimums are per style and per colour. Sizes can be split inside one colour.</p></div>
          <div className="table-wrap">
            <table className="lt stack">
              <thead><tr><th scope="col">Product line</th><th scope="col">Minimum order</th><th scope="col">Sample</th><th scope="col">Bulk</th></tr></thead>
              <tbody>
                {LINES.map((l) => {
                  const t = lineTerms(l.id);
                  return (
                    <tr key={l.id}>
                      <th scope="row" data-l="Product line">{l.name}</th>
                      <td data-l="Minimum order"><Fact v={t.moq} ph="Pieces" format={pieces} /></td>
                      <td data-l="Sample"><Fact v={t.sampleDays} ph="Days" format={days} /></td>
                      <td data-l="Bulk"><Fact v={t.bulkWeeks} ph="Weeks" format={weeks} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>Three ways to send us your idea</h2></div>
          <div className="send">
            <article><Icon name="doc" /><h3>A full tech pack</h3><p className="mute">Measurements, fabric, trims and artwork. The fastest route to an exact price.</p>
              <span>{SITE.techPackTemplate ? <a className="link" href={SITE.techPackTemplate}>Download our tech pack template <Icon name="arrow" /></a> : <Fact v={null} ph="Tech pack template PDF" fallback="" />}</span></article>
            <article><Icon name="camera" /><h3>A photo or a garment</h3><p className="mute">Send a reference photo, a sketch or post us a garment you like. We measure it and draft the spec with you.</p></article>
            <article><Icon name="grid" /><h3>A base style from us</h3><p className="mute">Choose a style from the catalogue and change colour, fabric weight, print and labels.</p><Link className="link" href="/catalogue">Open the catalogue <Icon name="arrow" /></Link></article>
          </div>
        </div>
      </div>

      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>Is private label with us a good fit?</h2><p className="lead">An honest answer up front saves both of us time.</p></div>
          <div className="fitlist">
            <article className="y"><h3>Good fit</h3><ul>
              <li><Icon name="check" /><span>Brands ordering <Fact v={SITE.moq} ph="Your MOQ" format={pieces} fallback="our minimum" /> or more per style</span></li>
              <li><Icon name="check" />Fleece, jersey, sportswear, socks and leather</li>
              <li><Icon name="check" /><span>Buyers who plan <Fact v={SITE.planAheadWeeks} ph="Weeks" format={weeks} fallback="a few months" /> ahead of their launch</span></li>
            </ul></article>
            <article className="n"><h3>Not the best fit</h3><ul>
              <li><Icon name="x" />Single pieces or print-on-demand</li>
              <li><Icon name="x" />Delivery needed inside two weeks</li>
              {showClaim(SITE.noTailoringOrBridal) && <li><Icon name="x" /><span>Tailored suits and bridal wear<ConfirmMark ok={SITE.noTailoringOrBridal} /></span></li>}
            </ul></article>
            <article className="t"><h3>How samples work</h3><ul>
              <li><Icon name="clock" /><span>Sample cost <Fact v={SITE.sampleCost} ph="Price per style" /></span></li>
              <li><Icon name="clock" /><span>Taken off your bulk order: <Fact v={SITE.sampleCredited} ph="Yes / No" fallback="ask us" /></span></li>
              <li><Icon name="clock" /><span>Courier to you in <Fact v={SITE.sampleCourierDays} ph="Days" format={days} fallback="a few days" /></span></li>
            </ul></article>
          </div>
        </div>
      </div>
    </>
  );
}
