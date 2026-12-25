import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Fact } from "@/components/Ph";
import { QuoteForm } from "@/components/QuoteForm";
import { SITE, whatsappLink } from "@/content/site";

export const metadata: Metadata = {
  title: "Request samples or a quote",
  description: "Three short steps. Get a unit price by quantity, the sample cost and a lead time for private label clothing, socks, uniforms, motorbike suits or medical tools.",
  alternates: { canonical: "/samples" },
};

export default function Samples() {
  const wa = whatsappLink();
  return (
    <section className="band" aria-labelledby="h-q">
      <div className="in">
        <div className="head"><h1 id="h-q">Samples and quote request</h1><p className="lead">Three short steps. Phone number and files are optional. We reply with a unit price, sample cost and lead time.</p></div>
        <div className="qlay">
          <QuoteForm replyHours={SITE.replyHours} />
          <aside className="aside">
            <div className="box">
              <h3>What happens next</h3>
              <ul className="nextlist">
                <li><Icon name="clock" /><span>A real person replies within <Fact v={SITE.replyHours} ph="Hours" format={(h) => `${h} hours`} fallback="one working day" />, on working days.</span></li>
                <li><Icon name="doc" /><span>You get a unit price by quantity, the sample cost and a lead time.</span></li>
                <li><Icon name="video" /><span>Want to see the factory first? Ask for a video call.</span></li>
              </ul>
            </div>
            <div className="box">
              <h3>Rather talk now?</h3>
              <p className="mute">
                Message us on WhatsApp at {wa ? <a href={wa} rel="noopener">+{SITE.whatsapp?.replace(/\D/g, "")}</a> : <Fact v={null} ph="Your WhatsApp number" fallback="our number on the contact page" />}{" "}
                or email {SITE.email ? <a href={`mailto:${SITE.email}`}>{SITE.email}</a> : <Fact v={null} ph="Your email" fallback="us" />}.
              </p>
              <Link className="btn b2 sm" href="/contact">All the ways to reach us</Link>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
