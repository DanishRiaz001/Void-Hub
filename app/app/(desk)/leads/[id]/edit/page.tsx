import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { countries } from "@/lib/leads/countries";
import { getLead } from "@/lib/leads/records";
import { LeadForm } from "../../_components/form-parts";
import { saveCompany } from "../../actions";

export const metadata: Metadata = { title: "Edit company" };

export default async function EditCompanyPage({ params }: PageProps<"/leads/[id]/edit">) {
  const lead = await getLead((await params).id);
  if (!lead) notFound();
  return (
    <>
      <PageHeader title="Edit company" above={lead.name} />
      <LeadForm
        action={saveCompany.bind(null, lead.id)}
        parts="company"
        saveLabel="Save company"
        backHref={`/leads/${lead.id}`}
        countries={countries}
        start={{
          name: lead.name,
          website: lead.domain,
          country: lead.country ?? "",
          city: lead.city ?? "",
          buyer_type: lead.buyer_type ?? "",
          notes: lead.notes ?? "",
        }}
      />
    </>
  );
}
