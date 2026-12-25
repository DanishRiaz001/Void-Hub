import type { Metadata } from "next";
import Link from "next/link";
import { Certs, Slot, Steps } from "@/components/Blocks";
import { Icon } from "@/components/Icon";
import { ConfirmMark, Fact, Ph } from "@/components/Ph";
import { SITE } from "@/content/site";
import { getCatalogue } from "@/lib/catalogue";
import { DEPARTMENTS, QC_STEPS } from "@/lib/data";
import { visibleCertificates } from "@/lib/terms";

export const metadata: Metadata = {
  title: "The factory",
  description: "Where your order is cut, sewn, printed, checked and packed in Pakistan. Departments, quality checks, certificates and the documents buyers ask for.",
  alternates: { canonical: "/factory" },
};

export default async function Factory() {
  const { certificates } = await getCatalogue();
  const certs = visibleCertificates(certificates);
  const team = SITE.team.filter((t) => t.name || !SITE.ready);
  const docs = SITE.documents.filter((d) => d.href || !SITE.ready);
  return (
    <>
      <div className="band">
        <div className="in fhero">
          <div className="sec">
            <h1>Where your order is made</h1>
            <p className="lead">Our factory in <Fact v={SITE.city} ph="City" fallback="Pakistan" />{SITE.city || !SITE.ready ? ", Pakistan" : ""} is where your order is cut, sewn, printed, checked and packed. Come and see it in person or on a video call.</p>
            <div className="btns">{SITE.bookingUrl ? <a className="btn b1" href={SITE.bookingUrl} rel="noopener">Book a factory video call</a> : <Link className="btn b1" href="/contact">Book a factory video call</Link>}</div>
          </div>
          <Slot icon="video" src={SITE.media.factoryVideo}>Your factory floor photo or 30-second video</Slot>
        </div>
      </div>
      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <dl className="nums">
            <div><dt>Making clothes since</dt><dd><Fact v={SITE.founded} ph="Year" fallback="Ask us" /></dd></div>
            <div><dt>People on the team</dt><dd><Fact v={SITE.teamSize} ph="Number" fallback="Ask us" /></dd></div>
            <div><dt>Machines</dt><dd><Fact v={SITE.machines} ph="Number" fallback="Ask us" /></dd></div>
            <div><dt>Pieces a month</dt><dd><Fact v={SITE.monthlyCapacity} ph="Capacity" fallback="Ask us" /></dd></div>
          </dl>
        </div>
      </div>
      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>{SITE.everythingUnderOneRoof === true || !SITE.ready ? "Every department, under one roof" : "Our departments"}<ConfirmMark ok={SITE.everythingUnderOneRoof} /></h2></div>
          <div className="depts">
            {DEPARTMENTS.map(([n, d]) => (
              <article key={n}>
                <Slot src={SITE.media.departments[n]}>{`Photo: ${n.toLowerCase()}`}</Slot>
                <h3>{n}</h3><p>{d}</p>
              </article>
            ))}
          </div>
        </div>
      </div>
      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in">
          <div className="head"><h2>Five quality checks on every order</h2><p className="lead">You get photos and a short report from the final check before you pay the balance.</p></div>
          <Steps n={5} list={QC_STEPS.map((q) => ({ name: q.name, what: q.what, when: q.aql ? (SITE.aql ? { text: SITE.aql } : SITE.ready ? undefined : { text: "AQL level to add" }) : undefined }))} />
        </div>
      </div>
      <div className="band" style={{ paddingTop: 0 }} id="certificates">
        <div className="in">
          <div className="head"><h2>Certificates and audits</h2><p className="lead">{SITE.ready ? "Each one with its number, expiry date and a link to check it." : "Add each one only once you hold it. Buyers check these numbers."}</p></div>
          <Certs list={certs} />
        </div>
      </div>
      <div className="band" style={{ paddingTop: 0 }}>
        <div className="in two">
          {team.length > 0 && (
            <div className="sec">
              <h2>The people you will talk to</h2>
              <p className="lead">Real names and faces, so you know who answers.</p>
              <div className="team">
                {team.map((t) => (
                  <article key={t.role}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {t.photo ? <img className="slot media" src={t.photo} alt={t.name ?? t.role} /> : <div className="slot">Photo</div>}
                    <b>{t.role}</b>{t.name ? <span>{t.name}</span> : <Ph>Name</Ph>}
                  </article>
                ))}
              </div>
            </div>
          )}
          {docs.length > 0 && (
            <div className="sec">
              <h2>Documents buyers ask for</h2>
              <p className="lead">Buyers in the UK, the US and Norway must check their suppliers. We make it easy.</p>
              <ul className="docs">
                {docs.map((doc) => (
                  <li key={doc.name}>
                    <span><Icon name="file" />{doc.name}</span>
                    {doc.href ? <a href={doc.href}>PDF</a> : <Ph>PDF</Ph>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
