import type { MessageMarks } from "./check-message";

/** The fake likes everything, so in tests the code checks decide the score. */
export function fakeCheckMessage(): MessageMarks {
  return {
    buyer_deals_in: "Made-up goods",
    use_for_our_product: "Sell it",
    buyer_would_use_it: "yes",
    names_true_detail: "yes",
    explains_fit: "yes",
    easy_question: "yes",
    clear_subject: "yes",
    sounds_natural: "yes",
    one_writer: "yes",
  };
}
