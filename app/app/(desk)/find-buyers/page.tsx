import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { businessSizes, buyerTypes, mayOffer, medicalSpecialties, placeInText, ruleFor } from "@/lib/find-buyers/choices";
import { loadCountryRules } from "@/lib/find-buyers/load";
import { certificateNeed } from "@/lib/find-buyers/typed-product";
import { countries } from "@/lib/leads/countries";
import { hasWorkspace } from "@/lib/leads/records";
import { listProducts, listSearches, loadSearchView, type SavedSearch, type SearchView } from "@/lib/find-buyers/view";
import { newBusinesses } from "@/lib/scout/scout";
import { requireWorkspace } from "@/lib/workspace";
import { KeepFresh, RepeatButton, Results } from "./results";
import { SearchForm } from "./search-form";
import { SocialProfiles } from "./social-profiles";

export const metadata: Metadata = { title: "Find buyers" };
export const maxDuration = 300;

const searchName = ({ buyer_type, country, product, product_text, specialty }: SavedSearch) =>
  `${buyer_type}${specialty ? ` (${specialty})` : ""} in ${placeInText(country)}${product_text || product ? `, ${product_text || product?.name}` : ""}`;

export default async function FindBuyersPage({ searchParams }: PageProps<"/find-buyers">) {
  if (!(await hasWorkspace())) {
    return (
      <>
        <PageHeader title="Find buyers" />
        <EmptyState title="No workspace yet." action={<ButtonLink href="/">Back to Today</ButtonLink>}>Your account is not linked to a workspace, so there is nothing to show.</EmptyState>
      </>
    );
  }
  const { supabase, workspace } = await requireWorkspace();
  const [{ search: wanted }, products, searches, rules] = await Promise.all([
    searchParams,
    listProducts(supabase, workspace.id),
    listSearches(supabase, workspace.id),
    loadCountryRules(supabase),
  ]);
  // The scout's own searches open only when asked for, so the owner's last search stays in front.
  const current = searches.find(({ id }) => id === wanted) ?? searches.find(({ buyer_type }) => buyer_type !== newBusinesses) ?? searches[0];
  const view = current ? await loadSearchView(supabase, workspace.id, current, rules) : null;
  const offerable = products.filter(mayOffer);
  const typed = current?.product_text ?? "";
  const offer = offerable.find(({ id }) => id === current?.product_id) ?? (typed ? undefined : offerable[0]);
  const certified = offerable.filter(({ certificate_path }) => certificate_path).map(({ category }) => category as string);
  const need = certificateNeed(typed);
  const noOffer = need && !certified.includes(need.category) ? need.note : null;

  return (
    <>
      <PageHeader
        title="Find buyers"
        description="Pick three things. The app searches, reads each website and shows the best matches first."
      />
      {products.length > 0 ? (
        <Panel>
          <SearchForm
            key={current?.id ?? "new"}
            who={[...buyerTypes]}
            where={countries.map(({ code, name }) => ({ value: code, label: name, inText: placeInText(code), rule: ruleFor(rules, code) }))}
            sizes={businessSizes.map(({ value, label }) => ({ value, label }))}
            offers={products.map((product) => ({
              value: product.id,
              label: mayOffer(product) ? product.name : `${product.name} (needs a certificate)`,
              disabled: !mayOffer(product),
            }))}
            specialties={medicalSpecialties.map((value) => ({ value, label: value }))}
            certified={certified}
            chosen={{
              who: buyerTypes.find((type) => type === current?.buyer_type) ?? buyerTypes[0],
              where: countries.find(({ code }) => code === current?.country)?.code ?? "US",
              size: businessSizes.find(({ value }) => value === current?.size)?.value ?? businessSizes[0].value,
              offer: offer?.id ?? "",
              typed,
              specialty: medicalSpecialties.find((value) => value === current?.specialty) ?? medicalSpecialties[0],
              repeat: current?.repeat_daily ?? false,
            }}
          />
        </Panel>
      ) : (
        <EmptyState
          title="Add a product first."
          action={<ButtonLink href="/products/new">Add a product</ButtonLink>}
        >
          The app compares every company with the products that you make.
        </EmptyState>
      )}
      {view ? (
        <CurrentSearch view={view} noOffer={noOffer} />
      ) : (
        products.length > 0 && (
          <Panel title="No searches yet.">
            <p className="text-quiet">Pick who, where and what above, then press Search now. The results appear here.</p>
          </Panel>
        )
      )}
      {current && <SocialProfiles searchId={current.id} />}
      {searches.length > 0 && <Searches searches={searches} currentId={current.id} />}
    </>
  );
}

function CurrentSearch({ view, noOffer }: { view: SearchView; noOffer: string | null }) {
  const { counts, findings, notBuyers, progress, searchError, waitingNote, working } = view;
  const [errorTitle, ...errorRest] = (searchError ?? "").split(/(?<=\.) /);
  const aboutProducts = searchError?.includes("Products");
  const nothing = findings.length === 0 && notBuyers.length === 0;

  return (
    <>
      {working && <KeepFresh />}
      {searchError && (
        <ErrorState title={errorTitle} action={aboutProducts ? <ButtonLink href="/products" look="outline">Open Products</ButtonLink> : <ButtonLink href="/settings" look="outline">Open Settings</ButtonLink>}>
          {errorRest.join(" ")}
        </ErrorState>
      )}
      {working && (
        <section role="status" className="rounded-panel-phone bg-brand-soft p-4.5 md:rounded-panel md:px-7 md:py-5">
          <p className="font-semibold">
            {waitingNote ?? (progress.total === 0 ? "Searching the web" : `Reading websites: ${progress.read} of ${progress.total} done`)}
          </p>
          {progress.total > 0 && (
            <progress aria-label="Websites read" value={progress.read} max={progress.total} className="mt-2 h-2.5 w-full accent-brand" />
          )}
          <p className="mt-1 text-note text-quiet">You can leave this page. The work goes on without it.</p>
        </section>
      )}
      {!(nothing && (working || searchError)) && (
        <Panel>
          <Results
            title={view.title}
            searchId={view.search.id}
            findings={findings}
            notBuyers={notBuyers}
            notBuyersCount={view.notBuyersCount}
            goodToSave={view.goodToSave}
            note={
              <div className="mt-1 text-quiet">
                {view.search.product_text && <p>{`Searched for: ${view.search.product_text}`}</p>}
                {view.search.product && !noOffer && <p>{`Offer: ${view.search.product.name}`}</p>}
                {noOffer && <p className="font-semibold text-ink">{`${noOffer} No offer is written to these companies until the certificate is in Products.`}</p>}
                {counts && !working && (
                  <p>
                    {`Last search: ${counts.results} ${counts.results === 1 ? "result" : "results"}, ${counts.added} new, ${counts.known} you already had.`}
                  </p>
                )}
                {counts?.problem && <p className="font-semibold text-ink">{counts.problem}</p>}
                {view.otherErrors.map((problem) => (
                  <p key={problem} className="font-semibold text-danger">{problem}</p>
                ))}
                {view.hiddenCount > 0 && <p>{`The best ${findings.length} are shown.`}</p>}
                {findings.length === 0 && <p>Try another buyer type, place or product.</p>}
              </div>
            }
          />
        </Panel>
      )}
    </>
  );
}

function Searches({ searches, currentId }: { searches: SavedSearch[]; currentId: string }) {
  return (
    <Panel title="Your searches">
      <ul>
        {searches.map((search) => (
          <li key={search.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3 first:border-t-0">
            <div className="min-w-0 flex-1 basis-64">
              <Link
                href={`/find-buyers?search=${search.id}`}
                aria-current={search.id === currentId ? "true" : undefined}
                className="inline-flex min-h-11 items-center font-semibold text-brand hover:text-brand-dark"
              >
                {searchName(search)}
              </Link>
              <p className="text-note text-quiet">
                {search.buyer_type === newBusinesses
                  ? "Found by the scout"
                  : search.repeat_daily
                    ? "Runs every morning at 9:00, Pakistan time"
                    : "Runs only when you search"}
              </p>
            </div>
            {search.buyer_type !== newBusinesses && <RepeatButton searchId={search.id} repeats={search.repeat_daily} name={searchName(search)} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
