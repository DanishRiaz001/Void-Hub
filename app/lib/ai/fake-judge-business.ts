import type { JudgeAnswer } from "./judge-business";

// Every sample website is judged as a buyer here. The rules in code still find the ones that are not.
export function fakeJudgeBusiness(): JudgeAnswer {
  return {
    what_it_does: "Sells clothing under its own name.",
    own_label: true,
    similar_products: true,
    small_company: true,
    kind: "own_brand",
    quote: "",
    could_buy: "yes",
  };
}
