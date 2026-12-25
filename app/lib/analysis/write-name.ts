import { compact } from "./read-text";

const TITLES = /^(?:mr|mrs|ms|miss|mx|dr|prof|sir|madam)\.?$/i;

// Words that say what someone does, or who a mailbox is for. A greeting with them is never a person.
const NOT_A_NAME = new Set(
  `owner co-owner founder cofounder co-founder ceo cfo coo cto cmo director manager managing general buyer buyers buying purchasing
  purchaser sales marketing team support info information contact contacts office admin administrator head chief executive
  officer president vice assistant designer design department customer customers service services hello hi dear there all
  everyone enquiries enquiry inquiries inquiry orders order wholesale press store shop partner partners lead proprietor staff
  the and of for at our your us we company brand studio group inc llc ltd gmbh co hr accounts account billing returns shipping
  careers jobs media pr creative unknown none null name mailbox desk crew`.split(/\s+/),
);
// "AhmedChief" is two words that touched on the page. Mc, Mac and O' names keep their second capital.
const GLUED = /^(?!Mc|Mac|O['’])\p{Lu}\p{Ll}+\p{Lu}/u;

const capitalised = (word: string) =>
  word.split("-").map((part) => (part ? part[0].toUpperCase() + part.slice(1).toLowerCase() : part)).join("-");

/** The first name of a real person, or null for a job title, an email address, a mailbox or the company itself. */
export function firstNameOf(contactName: string | null | undefined, companyName: string): string | null {
  const name = contactName?.replace(/\s+/g, " ").trim() ?? "";
  if (!name || /[^\p{L}\s'’.-]/u.test(name)) return null;
  const words = name.split(" ");
  while (words.length > 1 && TITLES.test(words[0])) words.shift();
  if (words.length > 4 || words.some((word) => !/^\p{L}[\p{L}'’.-]*$/u.test(word) || GLUED.test(word))) return null;
  if (words.some((word) => NOT_A_NAME.has(word.toLowerCase().replace(/[.'’]+$/, "")))) return null;
  if (compact(name) === compact(companyName) || compact(companyName).startsWith(compact(name))) return null;
  const first = words[0].replace(/\.$/, "");
  if (first.length < 2 || TITLES.test(first) || first.includes(".")) return null;
  // "jonah" and "JONAH" both become "Jonah"; "DeShawn" stays as written.
  return first === first.toLowerCase() || first === first.toUpperCase() ? capitalised(first) : first;
}

/** The company name as a greeting reads it: "LOST SOULS" becomes "Lost Souls", while "UN:IK" and "NYC" stay. */
export function greetingCompany(companyName: string): string {
  const name = companyName.replace(/[®™©]/g, "").replace(/\s+/g, " ").trim();
  if (/\p{Ll}/u.test(name)) return name;
  return name.split(" ").map((word) => (/^\p{Lu}{4,}$/u.test(word) ? capitalised(word) : word)).join(" ");
}
