const steps = [
  {
    title: "1. SPF: say that Google may send for you",
    lines: [
      "Sign in where you bought the domain and open its DNS page.",
      "Add a TXT record with the name @ and the value below. If an SPF record is there already, change that one. Do not add a second.",
    ],
    value: "v=spf1 include:_spf.google.com ~all",
  },
  {
    title: "2. DKIM: sign every email",
    lines: [
      "Wait 24 to 72 hours after you turn on Gmail for the domain.",
      "In the Google Admin console open Apps, Google Workspace, Gmail, Authenticate email. Choose the domain, press Generate New Record and pick 2048.",
      "Copy the name and value that Google shows into a new TXT record. The name is usually the one below.",
      "Go back to Google and press Start authentication.",
    ],
    value: "google._domainkey",
  },
  {
    title: "3. DMARC: say what happens to fakes",
    lines: [
      "Wait 48 hours after steps 1 and 2.",
      "Add a TXT record with the name _dmarc and the value below. Put your own report address in it.",
      "Read the reports for a few weeks. When your own emails pass, change none to quarantine, and later to reject.",
    ],
    value: "v=DMARC1; p=none; rua=mailto:reports@your-domain.com",
  },
];

const guides = [
  ["SPF", "https://knowledge.workspace.google.com/admin/security/set-up-spf"],
  ["DKIM", "https://knowledge.workspace.google.com/admin/security/set-up-dkim"],
  ["DMARC", "https://knowledge.workspace.google.com/admin/security/set-up-dmarc"],
];

export function DomainGuide() {
  return (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-brand">Show the three steps</summary>
      <div className="mt-3 space-y-6">
        <p>Do this once for the separate domain you use for outreach. It helps your emails arrive and stops others using your name.</p>
        {steps.map(({ title, lines, value }) => (
          <section key={title}>
            <h3 className="font-semibold">{title}</h3>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              {lines.map((line) => <li key={line}>{line}</li>)}
            </ul>
            <code className="mt-3 block rounded-button bg-page px-4 py-3 text-note">{value}</code>
          </section>
        ))}
        <p>A change can take up to 48 hours to work. To test it, send an email to a Gmail address, open it there, choose Show original, and look for PASS three times.</p>
        <p className="flex flex-wrap items-center gap-x-5">
          <span>Google&apos;s own guides:</span>
          {guides.map(([name, href]) => (
            <a key={name} href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 min-w-11 items-center font-semibold text-brand underline">
              {name}
            </a>
          ))}
        </p>
      </div>
    </details>
  );
}
