import type { Metadata } from "next";
import { Slot } from "@/components/Blocks";
import { BuyerClocks, PakistanTime, QuickMessage } from "@/components/Contact";
import { Icon } from "@/components/Icon";
import { Fact } from "@/components/Ph";
import { SITE, whatsappLink } from "@/content/site";

export const metadata: Metadata = {
  title: "Contact",
  description: "Message us on WhatsApp, send an email, or book a video call and we walk you round the factory in Pakistan.",
  alternates: { canonical: "/contact" },
};

export default function Contact() {
  const wa = whatsappLink("Hello, I would like to ask about private label production.");
  return (
    <>
      <div className="band">
        <div className="in">
          <div className="head"><h1>Contact us</h1><p className="lead">Message us on WhatsApp, send an email, or book a video call and we walk you round the factory.</p></div>
          <div className="chan">
            <article><Icon name="chat" /><h3>WhatsApp</h3><p className="mute">Fastest for quick questions and photos.</p>
              {wa ? <a href={wa} rel="noopener">+{SITE.whatsapp?.replace(/\D/g, "")}</a> : <Fact v={null} ph="Your WhatsApp number" fallback="Coming soon" />}</article>
            <article><Icon name="mail" /><h3>Email</h3><p className="mute">Best for tech packs and price lists.</p>
              {SITE.email ? <a href={`mailto:${SITE.email}`}>{SITE.email}</a> : <Fact v={null} ph="Your email" fallback="Use the form below" />}</article>
            <article><Icon name="video" /><h3>Video call</h3><p className="mute">See the factory and the fabrics live.</p>
              {SITE.bookingUrl ? <a href={SITE.bookingUrl} rel="noopener">Book a time</a> : <Fact v={null} ph="Booking link" fallback="Ask in your message" />}</article>
            <article><Icon name="pin" /><h3>Visit</h3><p className="mute">Buyers and inspectors are welcome.</p>
              <Fact v={SITE.address} ph="Factory address" fallback="Address on request" /></article>
          </div>
        </div>
      </div>
      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="clocks">
            <div className="home cob">
              <span>Right now in Pakistan</span>
              <PakistanTime />
              <span>We work <Fact v={SITE.workingHours} ph="Working hours" fallback="weekdays" />, Pakistan time, and reply within <Fact v={SITE.replyHours} ph="Hours" format={(h) => `${h} hours`} fallback="one working day" />.</span>
            </div>
            <BuyerClocks />
          </div>
        </div>
      </div>
      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in two">
          <QuickMessage />
          <div className="sec">
            <h2>Company details</h2>
            <dl className="kv">
              <div><dt>Registered name</dt><dd><Fact v={SITE.legalName} ph="Legal company name" fallback={SITE.name} /></dd></div>
              <div><dt>Registration</dt><dd><Fact v={SITE.registration} ph="Registration number" /></dd></div>
              <div><dt>Tax number</dt><dd><Fact v={SITE.taxNumber} ph="NTN" /></dd></div>
              <div><dt>Chamber member</dt><dd><Fact v={SITE.chamber} ph="Chamber and number" /></dd></div>
              <div><dt>Address</dt><dd><Fact v={SITE.address} ph="Street, city, Pakistan" /></dd></div>
            </dl>
            {SITE.mapUrl ? <a className="btn b2 sm" href={SITE.mapUrl} rel="noopener">Open the map</a> : <Slot icon="pin" className="slot map">Map of your factory location</Slot>}
          </div>
        </div>
      </div>
    </>
  );
}
