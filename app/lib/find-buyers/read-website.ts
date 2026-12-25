import { getAiProvider, readCompany } from "@/lib/ai";
import { judgeBusiness } from "@/lib/ai/judge-business";
import { JobInterrupted, type JobHandler } from "@/lib/jobs/types";
import { JobProblem } from "@/lib/jobs/types";
import { getCompanyReader, type ReadProblemCode } from "@/lib/reader";
import { loadCountryRules } from "./load";
import { withAi } from "./problems";
import { settleCountry } from "./settle-country";

const tryAgain = new Set<ReadProblemCode>(["busy", "timeout", "unreachable"]);
const leastText = 20;

type Company = {
  id: string;
  domain: string;
  status: string;
  search: { country: string; product_text: string; product: { name: string } | null } | null;
};

export const readWebsiteJob: JobHandler<"read_website"> = async (job, { db, signal, lastTry }) => {
  const { company_id } = job.payload;
  const { data: company, error } = await db
    .from("companies")
    .select("id, domain, status, search:searches!companies_search_id_fkey(country, product_text, product:products!searches_product_id_fkey(name))")
    .eq("workspace_id", job.workspace_id)
    .eq("id", company_id)
    .maybeSingle<Company>();
  if (error) throw new Error("Could not load the company.");
  if (!company || company.status !== "new") return;

  const noteProblem = async (code: string) => {
    const saved = await db.from("companies").update({ read_problem: code }).eq("workspace_id", job.workspace_id).eq("id", company.id);
    if (saved.error) throw new Error("Could not save the company.");
  };

  // Asked first, so that a website is not read when nobody can use the text.
  const ai = await withAi(async () => getAiProvider());
  const { pages, problem } = await getCompanyReader().read(company.domain, { signal });
  if (problem?.code === "stopped" || signal.aborted) throw new JobInterrupted();
  if (pages.length === 0 && problem) {
    if (tryAgain.has(problem.code) && !lastTry) throw new JobProblem(problem.message, { retry: true, technical: problem.code });
    return noteProblem(problem.code);
  }
  if (pages.map(({ text }) => text).join("").trim().length < leastText) return noteProblem("no_text");

  const facts = await withAi(() => readCompany({ pages, companyDomain: company.domain }, ai));
  const product = company.search?.product_text || company.search?.product?.name || "clothing";
  const judgement = await withAi(() => judgeBusiness({ pages, companyDomain: company.domain, product }, ai));
  const phones = [
    ...facts.contacts.flatMap(({ phone }) => phone ?? []),
    ...pages.flatMap(({ links }) => links.filter((link) => /^tel:/i.test(link))),
  ];
  const country = settleCountry({
    aiCountry: facts.country,
    searchedCountry: company.search?.country ?? null,
    domain: company.domain,
    phones,
    rules: await loadCountryRules(db),
  });
  const saved = await db.rpc("save_company_reading", {
    p_workspace: job.workspace_id,
    p_company: company.id,
    p_facts: { ...facts, country, judgement },
  });
  if (saved.error) throw new Error("Could not save what was read.");
};
