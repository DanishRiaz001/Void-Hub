import { looksLikeInstruction, type CompanyPage } from "@/lib/ai/evidence";
import { compact, linesOf } from "./read-text";

export type Person = { name: string; role: string | null; page: number; line: number };

const ROLES = [
  "managing director", "creative director", "general manager", "store manager", "shop manager", "sales manager",
  "wholesale manager", "buying manager", "purchasing manager", "head buyer", "co-founder", "cofounder", "founder", "co-owner",
  "owner", "proprietor", "buyer", "purchaser", "manager", "director", "ceo", "president", "geschäftsführerin", "geschäftsführer",
  "inhaberin", "inhaber",
];

/** Any case for the job words, while names still need their capital letters (the i flag would also loosen \p{Lu}). */
const anyCase = (text: string) => text.replace(/\p{L}/gu, (letter) => `[${letter.toLowerCase()}${letter.toUpperCase()}]`);
const ROLE = `(?:${ROLES.map(anyCase).join("|")})s?`;
const ROLES_AT = new RegExp(`(?<![\\p{L}])(${ROLE}(?:\\s(?:&|and)\\s${ROLE})?)(?![\\p{L}])`, "gu");
const ROLE_ONLY = new RegExp(`^(?:the |our )?(${ROLE}(?:\\s(?:&|and)\\s${ROLE})?)$`, "u");

const WORD = String.raw`\p{Lu}['’]?\p{L}*\p{Ll}(?:-\p{Lu}\p{Ll}+)?`;
const PARTICLE = "(?:van|von|de|der|den|da|di|du|del|la|le|bin|al|ter)";
const NAME = `${WORD}(?: (?:${PARTICLE} ){0,2}${WORD}){0,2}`;

const AFTER_MARK = new RegExp(`^\\s*[:\\-–—|,]\\s*(${NAME})`, "u");
const AFTER_SPACE = new RegExp(`^\\s+(?:is\\s+)?(${NAME})`, "u");
const OUR = /(?:^|\s)(?:our|the|my|your|ask for|meet)\s+$/i;
const BEFORE_ROLE = new RegExp(`(${NAME})\\s*(?:,|\\s[-–—]|\\()\\s*(?:the\\s|our\\s)?$`, "u");
// After "Jane Doe, founder" comes the end, a mark or a small word, not a heading such as "Buyer Protection".
const ROLE_ENDS = /^(?:\s*$|\s*[,.:;)!?–—-]|\s+(?:of|at|and|&|for|in|since|here)\b)/i;
const IS_ROLE = new RegExp(`(${NAME}) is (?:the|our|a) (${ROLE})(?![\\p{L}])`, "gu");
const BY = new RegExp(`(?<![\\p{L}])([Ff]ounded|[Oo]wned|[Ss]tarted)(?: in \\d{4})? by (${NAME})`, "gu");
const I_AM = new RegExp(`(?<![\\p{L}])(?:I'm|I’m|I am|[Mm]y name is) (${NAME}),? (?:the |your |a )?(${ROLE})(?![\\p{L}])`, "gu");
const NAME_ONLY = new RegExp(`^${NAME}$`, "u");

const STOP = new Set(
  `contact contacts email e-mail mail phone call tel us our we the team shop store stores street wholesale sales support customer
  customers service services hello hi dear welcome home about ask visit open for write follow instagram facebook linkedin tiktok
  monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october
  november december inc ltd llc gmbh co company apparel clothing goods supply studio wear brand label collection and or mr mrs ms
  dr new story united states kingdom avenue road lane founder owner buyer manager director meet hours shipping returns orders
  order press careers jobs privacy policy terms please position available wanted hiring chief executive officer`.split(/\s+/),
);

// "AhmedChief" is two words that touched on the page. Mc, Mac and O' names keep their second capital.
const GLUED = /^(?!Mc|Mac|O['’])\p{Lu}\p{Ll}+\p{Lu}/u;
// "By Thomas" is the writer of a blog post, not a contact.
const BYLINE = /^(by|posted|written|author)$/i;

function tidy(raw: string, companyName: string): string | null {
  const words = raw.trim().split(" ");
  if (BYLINE.test(words[0] ?? "") || words.some((word) => GLUED.test(word))) return null;
  while (words.length && STOP.has(words[0].toLowerCase())) words.shift();
  while (words.length && STOP.has(words.at(-1)!.toLowerCase())) words.pop();
  if (!words.length || words.some((word) => STOP.has(word.toLowerCase()))) return null;
  const name = words.join(" ");
  const company = compact(companyName);
  if (!NAME_ONLY.test(name) || compact(name) === company || company.startsWith(compact(name))) return null;
  return name;
}

function tidyRole(role: string): string {
  return role.replace(/\s+/g, " ").toLowerCase().replace(/\bceo\b/, "CEO");
}

/** A first name alone becomes the full name written elsewhere on the pages, when there is exactly one. */
function fullName(name: string, pages: CompanyPage[]): string | null {
  if (name.includes(" ")) return name;
  const pattern = new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (?:${PARTICLE} )?(${WORD})(?![\\p{L}])`, "gu");
  const surnames = new Set(
    pages.flatMap((page) => [...page.text.matchAll(pattern)].map((match) => match[1])).filter((word) => !STOP.has(word.toLowerCase())),
  );
  return surnames.size === 1 ? `${name} ${[...surnames][0]}` : null;
}

/** People that the pages name together with their job, such as "Owner: Jonah Reyes" or "Dana is the owner". */
export function findPeople(pages: CompanyPage[], companyName: string): Person[] {
  const people: Person[] = [];
  // A first name alone is kept only where the page plainly speaks about a person ("Dana is the owner").
  const add = (raw: string, role: string | null, page: number, line: number, firstNameIsEnough: boolean) => {
    const tidied = tidy(raw, companyName);
    const name = tidied && (fullName(tidied, pages) ?? (firstNameIsEnough ? tidied : null));
    if (!name) return;
    const known = people.find((person) => person.name.toLowerCase() === name.toLowerCase());
    if (known) known.role ??= role && tidyRole(role);
    else people.push({ name, role: role && tidyRole(role), page, line });
  };

  pages.forEach((page, pageIndex) => {
    const lines = linesOf(page.text);
    lines.forEach((line, index) => {
      if (!line || looksLikeInstruction(line)) return;
      for (const match of line.matchAll(ROLES_AT)) {
        const rest = line.slice(match.index + match[0].length);
        const start = line.slice(0, match.index);
        const after = rest.match(AFTER_MARK) ?? (OUR.test(start) ? rest.match(AFTER_SPACE) : null);
        if (after) add(after[1], match[1], pageIndex, index, false);
        const before = ROLE_ENDS.test(rest) ? start.match(BEFORE_ROLE) : null;
        if (before) add(before[1], match[1], pageIndex, index, false);
      }
      if (line.includes(" is ")) for (const match of line.matchAll(IS_ROLE)) add(match[1], match[2], pageIndex, index, true);
      if (/\b(?:I'm|I’m|I am|name is)\b/i.test(line)) for (const match of line.matchAll(I_AM)) add(match[1], match[2], pageIndex, index, true);
      if (line.includes(" by ")) for (const match of line.matchAll(BY)) add(match[2], /^owned$/i.test(match[1]) ? "owner" : "founder", pageIndex, index, false);

      // A name card: the name, and its job on the line below (or, failing that, above).
      const role = line.match(ROLE_ONLY)?.[1];
      const near = [index - 1, index + 1].find((at) => lines[at]?.includes(" ") && NAME_ONLY.test(lines[at]));
      if (role && near !== undefined) add(lines[near], role, pageIndex, near, false);
    });
  });
  return people;
}
