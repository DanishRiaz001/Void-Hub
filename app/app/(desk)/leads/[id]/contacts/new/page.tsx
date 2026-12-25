import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { getLead } from "@/lib/leads/records";
import { LeadForm } from "../../../_components/form-parts";
import { addContact } from "../../../actions";

export const metadata: Metadata = { title: "Add a contact" };

export default async function NewContactPage({ params }: PageProps<"/leads/[id]/contacts/new">) {
  const lead = await getLead((await params).id);
  if (!lead) notFound();
  return (
    <>
      <PageHeader title="Add a contact" above={lead.name} description="Use business details only. Leave a box empty if you do not know." />
      <LeadForm action={addContact.bind(null, lead.id)} parts="contact" saveLabel="Save contact" backHref={`/leads/${lead.id}`} />
    </>
  );
}
