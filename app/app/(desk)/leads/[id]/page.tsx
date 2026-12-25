import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { cleanDomain, webAddress } from "@/lib/csv/clean";
import { countryName } from "@/lib/leads/countries";
import { shortDate } from "@/lib/leads/dates";
import { getHistory, getLead, type Lead, type LeadContact } from "@/lib/leads/records";
import { ConfirmButton } from "../_components/confirm-button";
import { PermissionForm } from "../_components/permission-form";
import { confirmPermission, deleteContact, removePermission, stopCompany } from "../actions";

export async function generateMetadata({ params }: PageProps<"/leads/[id]">): Promise<Metadata> {
  return { title: (await getLead((await params).id))?.name ?? "Page not found" };
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0 flex-[1_1_200px]">
      <dt className="text-label text-quiet">{label}</dt>
      <dd className="font-semibold wrap-anywhere">{children || "Not known"}</dd>
    </div>
  );
}

const Details = ({ children }: { children: ReactNode }) => <dl className="flex flex-wrap gap-x-6 gap-y-4">{children}</dl>;

function OutsideLink({ address, children }: { address: string; children: string }) {
  const href = webAddress(address);
  if (!href) return children;
  return <a href={href} target="_blank" rel="noopener noreferrer" className="text-brand underline hover:text-brand-dark">{children}</a>;
}

function socialText(address: string): string {
  const name = /^https:\/\/www\.instagram\.com\/([a-z0-9._]+)\/?$/i.exec(address)?.[1];
  return name ? `@${name}` : address.replace(/^https?:\/\/(www\.)?/i, "");
}

const nameOf = (contact: LeadContact) => contact.full_name ?? contact.email ?? "This contact";

function ContactPanel({ lead, contact }: { lead: Lead; contact: LeadContact }) {
  const social = contact.social_url;
  const isInstagram = social !== null && cleanDomain(social) === "instagram.com";
  const { permission } = contact;
  return (
    <Panel>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="min-w-0 text-heading-phone font-bold md:text-heading">Contact</h2>
        <ButtonLink href={`/leads/${lead.id}/contacts/${contact.id}`} look="outline" aria-label={`Edit ${nameOf(contact)}`}>Edit</ButtonLink>
      </div>
      <Details>
        <Detail label="Name">{contact.full_name ?? "Owner not found"}</Detail>
        <Detail label="Role">{contact.role}</Detail>
        <Detail label="Email">{contact.email}</Detail>
        <Detail label="Phone">{contact.phone}</Detail>
        <Detail label={isInstagram ? "Instagram" : "Social link"}>
          {social && <OutsideLink address={social}>{socialText(social)}</OutsideLink>}
        </Detail>
        <Detail label="Found on"><OutsideLink address={contact.source_url}>{contact.source_url}</OutsideLink></Detail>
        <Detail label="OK to email">{!contact.email && permission.mayEmail ? "No email address yet" : permission.text}</Detail>
        {contact.permission_ok && contact.permission_note && <Detail label="How they gave permission">{contact.permission_note}</Detail>}
      </Details>
      <div className="mt-5 space-y-3">
        {permission.canConfirm && <PermissionForm action={confirmPermission.bind(null, lead.id, contact.id)} who={nameOf(contact)} />}
        {contact.permission_ok && (
          <ConfirmButton
            action={removePermission.bind(null, lead.id, contact.id)}
            label="Remove permission"
            question={`Remove the permission for ${nameOf(contact)}?`}
            explain="We will not email this person until you add permission again."
            confirmLabel="Yes, remove it"
          />
        )}
        <ConfirmButton
          action={deleteContact.bind(null, lead.id, contact.id)}
          label="Delete this contact"
          question={`Delete ${nameOf(contact)}?`}
          explain="This removes their details, messages and replies for good. Only the email address is kept, so that we never write to it again. You cannot undo this."
          confirmLabel="Yes, delete"
        />
      </div>
    </Panel>
  );
}

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const lead = await getLead((await params).id);
  if (!lead) notFound();
  const history = await getHistory(lead.id);
  const now = new Date();
  const stopped = lead.status === "stopped";
  const waiting = lead.contacts
    .flatMap((contact) => contact.replies.map((reply) => ({ ...reply, contact })))
    .filter((reply) => !reply.handled_at && reply.label !== "auto_reply")
    .sort((a, b) => b.received_at.localeCompare(a.received_at))[0];
  const description = [
    lead.fit_score ? `Fit ${lead.fit_score} of 10.` : "No fit score yet.",
    lead.product ? `Best product to offer: ${lead.product.name}.` : "No best product yet.",
  ].join(" ");

  return (
    <>
      <PageHeader
        title={lead.name}
        description={description}
        actions={
          <>
            {!stopped && <ButtonLink href={`/orders/new?company=${lead.id}`}>Make a quote</ButtonLink>}
            <ButtonLink href="/leads" look="outline">Back to leads</ButtonLink>
          </>
        }
      />
      <p className="flex flex-wrap items-center gap-3">
        <StatusBadge status={lead.status} />
        <span><span className="text-quiet">Next step:</span> <strong>{lead.next}</strong></span>
      </p>
      <div className="grid items-start gap-3.5 md:gap-6 xl:grid-cols-[3fr_2fr]">
        <div className="grid min-w-0 gap-3.5 md:gap-6">
          {stopped && (
            <Panel title="Do not contact">
              <p>All email to this company is stopped for good. Its email addresses are blocked.</p>
            </Panel>
          )}
          {waiting && !stopped && (
            <Panel tone="act" title={`${waiting.contact.full_name ?? "The buyer"} replied`}>
              <p className="whitespace-pre-line">{waiting.body.length > 600 ? `${waiting.body.slice(0, 600)}…` : waiting.body}</p>
            </Panel>
          )}
          <Panel title="History">
            <ol>
              {history.entries.map((entry) => (
                <li key={entry.id} className="grid grid-cols-[74px_minmax(0,1fr)] gap-4 border-b border-line py-3.5 last:border-b-0">
                  <time dateTime={entry.created_at} className="text-quiet">{shortDate(entry.created_at, now)}</time>
                  <div>
                    <p className="font-semibold">{entry.action}</p>
                    {entry.detail && <p className="whitespace-pre-line text-quiet">{entry.detail}</p>}
                  </div>
                </li>
              ))}
            </ol>
            {history.total === 0 && <p>Saved on {shortDate(lead.created_at, now)}. Nothing else has happened yet.</p>}
            {history.total > history.entries.length && (
              <p className="mt-3 text-quiet">Showing the newest {history.entries.length} of {history.total}.</p>
            )}
          </Panel>
        </div>
        <div className="grid min-w-0 gap-3.5 md:gap-6">
          <Panel>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-heading-phone font-bold md:text-heading">Company</h2>
              <ButtonLink href={`/leads/${lead.id}/edit`} look="outline" aria-label="Edit company">Edit</ButtonLink>
            </div>
            <Details>
              <Detail label="Website"><OutsideLink address={`https://${lead.domain}`}>{lead.domain}</OutsideLink></Detail>
              <Detail label="Buyer type">{lead.buyer_type}</Detail>
              <Detail label="City">{lead.city}</Detail>
              <Detail label="Country">{lead.country && countryName(lead.country)}</Detail>
              {lead.fit_reason && <Detail label="Why this fit">{lead.fit_reason}</Detail>}
              {lead.notes && <Detail label="Notes"><span className="whitespace-pre-line">{lead.notes}</span></Detail>}
            </Details>
          </Panel>
          {lead.contacts.map((contact) => <ContactPanel key={contact.id} lead={lead} contact={contact} />)}
          <ButtonLink href={`/leads/${lead.id}/contacts/new`} look="outline">Add a contact</ButtonLink>
          {!stopped && (
            <ConfirmButton
              action={stopCompany.bind(null, lead.id)}
              label="Stop contacting this company"
              question={`Stop contacting ${lead.name}?`}
              explain="We cancel every waiting message and block every email address of this company. You cannot undo this."
              confirmLabel="Yes, stop"
            />
          )}
        </div>
      </div>
    </>
  );
}
