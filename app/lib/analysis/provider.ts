import type { CheckMessageInput } from "@/lib/ai/check-message";
import { AiError } from "@/lib/ai/errors";
import type { JudgeBusinessInput } from "@/lib/ai/judge-business";
import type { AiProvider } from "@/lib/ai/provider";
import type { ReadCompanyInput } from "@/lib/ai/read-company";
import type { ScoreFitInput } from "@/lib/ai/score-fit";
import type { WriteMessageInput } from "@/lib/ai/write-message";
import { checkByRules } from "./check-message";
import { analyseFit } from "./fit";
import { analyseBusiness } from "./judge";
import { analyseCompany } from "./read-facts";
import { writeFromTemplate } from "./write-message";

/**
 * The app's own analysis: fixed rules and templates in code, with no AI program, so nothing leaves the app.
 * Its answers go through the same checks as an AI answer. Sorting replies and answering them stay with the owner.
 */
export const builtInProvider: AiProvider = {
  async complete({ task, input }) {
    if (task === "readCompany") return analyseCompany(input as ReadCompanyInput);
    if (task === "judgeBusiness") return analyseBusiness(input as JudgeBusinessInput);
    if (task === "scoreFit") return analyseFit(input as ScoreFitInput);
    if (task === "writeMessage") return writeFromTemplate(input as WriteMessageInput);
    if (task === "checkMessage") return checkByRules(input as CheckMessageInput);
    throw new AiError("missing_setting", `${task} needs the Claude key and the two model names`, { task });
  },
};
