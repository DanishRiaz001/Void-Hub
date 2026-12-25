import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { getLead } from "@/lib/leads/records";
import { LeadForm } from "../../../_components/form-parts";
import { saveContact } from "../../../actions";

export const metadata: Metadata = { title: "Edit contact" };

export default async function EditContactPage({ params }: PageProps<"/leads/[id]/contacts/[contactId]">) {
  const { id, contactId } = await params;
  const lead = await getLead(id);
  const contact = lead?.contacts.find((item) => item.id === contactId);
  if (!lead || !contact) notFound();
  return (
    <>
      <PageHeader title="Edit contact" above={lead.name} />
      <LeadForm
        action={saveContact.bind(null, lead.id, contact.id)}
        parts="contact"
        saveLabel="Save contact"
        backHref={`/leads/${lead.id}`}
        start={{
          full_name: contact.full_name ?? "",
          role: contact.role ?? "",
          email: contact.email ?? "",
          phone: contact.phone ?? "",
          social_url: contact.social_url ?? "",
          source_url: contact.source_url,
        }}
      />
    </>
  );
}
