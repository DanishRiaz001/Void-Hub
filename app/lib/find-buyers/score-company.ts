import { scoreFit } from "@/lib/ai";
import type { ProductRecord } from "@/lib/ai/product";
import { JobProblem, type JobHandler } from "@/lib/jobs/types";
import { whyNot, type BusinessJudgement } from "./business-kinds";
import { finalScore } from "./final-score";
import { loadOfferable } from "./load";
import { withAi } from "./problems";
import { offersFor } from "./typed-product";

type Company = {
  id: string;
  name: string;
  country: string | null;
  city: string | null;
  buyer_type: string | null;
  what_they_sell: string | null;
  fit_score: number | null;
  is_finding: boolean;
  business_kind: BusinessJudgement["kind"] | null;
  could_buy: BusinessJudgement["could_buy"] | null;
  buy_signals: BusinessJudgement["signals"];
  search: { product_id: string | null; product_text: string } | null;
};

/** One AI opinion about the fit, put together with what the judge found on the website. */
async function score(company: Company, offerable: ProductRecord[]) {
  const { name: company_name, country, city, buyer_type, what_they_sell, business_kind: kind, could_buy, buy_signals: signals, search } = company;
  const offers = offersFor(search?.product_text ?? "", offerable);
  if (kind && could_buy === "no") {
    const offer = offers.find(({ id }) => id === search?.product_id) ?? offers[0];
    return { fit_score: finalScore({ kind, could_buy, signals }, null), fit_reason: whyNot(kind), offer_product_id: offer?.id ?? null };
  }
  const judged = kind && could_buy ? { kind, could_buy, signals } : null;
  if (offerable.length === 0) {
    if (judged) {
      return { fit_score: finalScore(judged, null), fit_reason: "This business could buy such products. You have no product to offer it yet.", offer_product_id: null };
    }
    throw new JobProblem("There is no product to offer. Add a product or its certificate first, then search again.", { retry: false });
  }
  const products = offers.length > 0 ? offers : offerable;
  const fit = await withAi(() => scoreFit({ company: { company_name, country, city, buyer_type, what_they_sell }, products }));
  return {
    fit_score: judged ? finalScore(judged, fit.fit_score) : fit.fit_score,
    fit_reason: fit.fit_reason,
    // Without a product to offer, no first message is written.
    offer_product_id: offers.length > 0 ? fit.best_product_id : null,
  };
}

export const scoreCompanyJob: JobHandler<"score_company"> = async (job, { db }) => {
  const { data: company, error } = await db
    .from("companies")
    .select("id, name, country, city, buyer_type, what_they_sell, fit_score, is_finding, business_kind, could_buy, buy_signals, search:searches!companies_search_id_fkey(product_id, product_text)")
    .eq("workspace_id", job.workspace_id)
    .eq("id", job.payload.company_id)
    .maybeSingle<Company>();
  if (error) throw new Error("Could not load the company.");
  if (!company) return;

  if (company.fit_score === null) {
    const scored = await score(company, await loadOfferable(db, job.workspace_id));
    const saved = await db
      .from("companies")
      .update(scored)
      .eq("workspace_id", job.workspace_id)
      .eq("id", company.id)
      .is("fit_score", null);
    if (saved.error) throw new Error("Could not save the score.");
  }

  // The owner may have saved the company before its score was ready.
  const planned = await db.rpc("enqueue_drafts", { p_workspace: job.workspace_id, p_companies: [company.id] });
  if (planned.error) throw new Error("Could not plan the first message.");
};
