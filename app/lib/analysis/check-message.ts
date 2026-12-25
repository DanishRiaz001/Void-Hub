import type { CheckMessageInput, MessageMarks } from "@/lib/ai/check-message";
import { explainsFit, namesDetail } from "./check-fit";
import { dealsIn, plannedUse, wouldUseIt } from "./check-goods";
import { clearSubject, easyQuestion, soundsNatural } from "./check-style";
import { hasWord, tellingWords } from "./check-text";
import { oneWriter } from "./check-voice";

/**
 * The app's own email check: fixed rules in code, in the form the AI fills in.
 * lib/drafts/score.ts turns these marks into the score, and its own rules still cap it where the code is sure.
 */
export function checkByRules(input: CheckMessageInput): MessageMarks {
  const { subject, body, step, company, product, senderName } = input;
  const use = wouldUseIt(product, company);
  const known = tellingWords(`${product.name} ${company.what_they_sell ?? ""}`);
  const aboutGoods = (text: string) => tellingWords(text).some((word) => hasWord(known, word));
  return {
    buyer_deals_in: dealsIn(company).slice(0, 300),
    use_for_our_product: plannedUse(company, use).slice(0, 300),
    buyer_would_use_it: use,
    names_true_detail: namesDetail(input),
    explains_fit: explainsFit(input, use),
    easy_question: easyQuestion(body),
    clear_subject: clearSubject(subject, step, { company: company.company_name, product: product.name }, aboutGoods),
    sounds_natural: soundsNatural(body),
    one_writer: oneWriter(body, senderName),
  };
}
