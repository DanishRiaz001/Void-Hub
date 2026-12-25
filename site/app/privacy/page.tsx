import type { Metadata } from "next";
import { Fact, Ph } from "@/components/Ph";
import { SITE } from "@/content/site";

export const metadata: Metadata = {
  title: "Privacy notice",
  description: "What VOID SUPPLY CO. does with the details you send through this website.",
  alternates: { canonical: "/privacy" },
};

export default function Privacy() {
  return (
    <section className="band" aria-labelledby="h-privacy">
      <div className="in prose">
        <h1 id="h-privacy">Privacy notice</h1>
        {!SITE.ready && <p className="fmsg">Draft to review before launch. Ask a data protection adviser to check it against how you really handle enquiries. <Ph>Review</Ph></p>}
        <p className="lead">This notice explains what we do with the details you send through this website.</p>

        <h2>Who we are</h2>
        <p><Fact v={SITE.legalName} ph="Legal company name" fallback={SITE.name} />, trading as {SITE.name}, <Fact v={SITE.address} ph="Address" fallback="Pakistan" />. Contact for privacy questions: <Fact v={SITE.email} ph="Your email" fallback="use the contact form" />.</p>

        <h2>What we collect</h2>
        <ul>
          <li>What you type into the quote or message form: name, company, work email, country, buyer type, and optionally phone, website, order details and notes.</li>
          <li>Files you choose to upload, such as tech packs or artwork.</li>
          <li>Basic technical data our hosting provider records to keep the site safe, such as your IP address and browser type.</li>
        </ul>

        <h2>Why we use it</h2>
        <ul>
          <li>To answer your enquiry and prepare a quote or sample. This is a step you ask for before a possible contract, and in our legitimate interest as a supplier.</li>
          <li>To send you news about fabrics and styles, only if you tick the box for it. You can stop this at any time by replying &ldquo;stop&rdquo; or writing to us.</li>
        </ul>
        <p>We do not sell your details, and we do not use advertising or tracking cookies.</p>

        <h2>Where it is kept and for how long</h2>
        <p>Enquiries are stored in our customer database, hosted by Supabase <Fact v={null} ph="Data region, for example EU (Frankfurt)" fallback="" />. We keep enquiries that do not lead to an order for <Fact v={null} ph="Number of months" fallback="as long as needed to answer them" />, then delete them.</p>

        <h2>Your browser</h2>
        <p>The enquiry list and an unfinished quote form are saved in your own browser (local storage) so they are still there when you come back. They are not sent to us until you press send. Clearing your browser data removes them.</p>

        <h2>Your rights</h2>
        <p>You can ask to see, correct or delete your details, object to how we use them, or withdraw consent to news emails. If you are in the UK or the EU you can also complain to your data protection authority, for example the ICO in the UK.</p>
      </div>
    </section>
  );
}
