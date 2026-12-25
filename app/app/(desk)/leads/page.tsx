import type { Metadata } from "next";
import Form from "next/form";
import { Button, ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/states";
import { leadStatuses, StatusBadge } from "@/components/ui/status-badge";
import { RowLink, Table } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { placeText } from "@/lib/leads/countries";
import { hasWorkspace, leadsPerPage, listLeads } from "@/lib/leads/records";
import { leadsHref, readFilter } from "@/lib/leads/search";

export const metadata: Metadata = { title: "Leads" };

const columns = [
  { title: "Company and owner", width: "25%" },
  { title: "Email and phone", width: "24%" },
  { title: "Place", width: "16%" },
  { title: "Fit", width: "8%" },
  { title: "Status", width: "12%" },
  { title: "Next step", width: "15%" },
];

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const filter = readFilter(await searchParams);
  const { q, status } = filter;
  const { leads, total, page } = (await hasWorkspace()) ? await listLeads(filter) : { leads: [], total: 0, page: 1 };
  const isFiltered = Boolean(q || status);
  const pages = Math.ceil(total / leadsPerPage);

  return (
    <>
      <PageHeader
        title="Leads"
        description="Every company you have saved, with who to contact and what to do next."
        actions={
          <>
            <ButtonLink href="/leads/import" look="outline">Import a file</ButtonLink>
            <ButtonLink href="/leads/new">Add a lead</ButtonLink>
          </>
        }
      />
      {total === 0 && !isFiltered ? (
        <EmptyState title="No leads yet." action={<ButtonLink href="/find-buyers">Find buyers</ButtonLink>}>
          Companies you save from a search will show here. You can also add one by hand or import a file.
        </EmptyState>
      ) : (
        <>
          <section aria-label="Filter leads" className="flex flex-wrap items-center gap-3">
            <Form key={q} action="/leads" role="search" className="flex min-w-0 flex-[1_1_300px] gap-2 lg:max-w-100">
              <input
                type="search"
                name="q"
                aria-label="Search leads"
                placeholder="Search name, owner or city"
                defaultValue={q}
                maxLength={100}
                className="min-h-12 w-full min-w-0 rounded-button border-[1.5px] border-field bg-white pr-1 pl-3.5 text-ink placeholder:text-quiet"
              />
              {status && <input type="hidden" name="status" value={status} />}
              <Button type="submit" look="outline" aria-label="Search" className="w-12 shrink-0 px-0!">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="M16 16l4.5 4.5" />
                </svg>
              </Button>
            </Form>
            <Tabs
              label="Status"
              items={[
                { href: leadsHref({ q }), label: "All", selected: !status },
                ...leadStatuses.map((value) => ({
                  href: leadsHref({ q, status: value }),
                  label: value[0].toUpperCase() + value.slice(1),
                  selected: value === status,
                })),
              ]}
            />
          </section>
          {total === 0 ? (
            <EmptyState title="No leads match." action={<ButtonLink href="/leads" look="outline">Show all leads</ButtonLink>}>
              Try fewer letters or another status.
            </EmptyState>
          ) : (
            <Table
              caption="Leads"
              columns={columns}
              rows={leads.map((lead) => {
                const contact = lead.contacts.find(({ email }) => email) ?? lead.contacts[0];
                const others = lead.contacts.length - 1;
                return {
                  key: lead.id,
                  cells: [
                    <>
                      <RowLink href={`/leads/${lead.id}`}>{lead.name}</RowLink>
                      <div className="text-quiet">
                        {contact?.full_name ?? "Owner not found"}
                        {others > 0 && `, and ${others} more`}
                      </div>
                    </>,
                    <>
                      <div>{contact?.email ?? "No email"}</div>
                      <div className="text-quiet">{contact?.phone ?? "No phone"}</div>
                    </>,
                    placeText(lead.city, lead.country) || "Not known",
                    lead.fit_score ? <strong>{lead.fit_score}</strong> : <span className="text-quiet">No score</span>,
                    <StatusBadge key="status" status={lead.status} />,
                    lead.next,
                  ],
                };
              })}
            />
          )}
          {pages > 1 && (
            <nav aria-label="Pages" className="flex flex-wrap items-center gap-3">
              {page > 1 && <ButtonLink href={leadsHref({ q, status, page: page - 1 })} look="outline">Back</ButtonLink>}
              <p>Page {page} of {pages}, {total} leads</p>
              {page < pages && <ButtonLink href={leadsHref({ q, status, page: page + 1 })} look="outline">Next</ButtonLink>}
            </nav>
          )}
        </>
      )}
    </>
  );
}
