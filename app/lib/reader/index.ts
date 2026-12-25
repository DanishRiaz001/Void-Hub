import { fakesAreOn } from "@/lib/search/use-fakes";
import { createFakeReader } from "./fake";
import { createSafeReader } from "./reader";
import type { CompanyReader } from "./types";

let realReader: CompanyReader | null = null;

export function getCompanyReader(): CompanyReader {
  if (fakesAreOn()) return createFakeReader();
  // One shared reader, so the 2 second gap also holds between two searches running at once.
  return (realReader ??= createSafeReader());
}

export { ReadError, type CompanyReader, type ReadPage, type ReadProblemCode, type SiteReading } from "./types";
