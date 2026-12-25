import type { Mark } from "@/lib/ai/check-message";
import { PLACEHOLDERS } from "@/lib/ai/draft-rules";
import { greetingLine, linesIn, sentencesIn, signOffLine } from "./check-text";

const allowed = new Set<string>(Object.values(PLACEHOLDERS));

// Marks a template or a writing program leaves behind.
const leftovers = [
  /\{\{?\s*[\p{L}\p{N} _.-]{1,30}\s*\}?\}/u,
  /<\s*(?:name|first[ _]?name|last[ _]?name|company|brand|product|your name|sender|contact)\s*>/i,
  /%[a-z_]{3,30}%/i,
  /\b(?:lorem ipsum|insert (?:name|company|here|your)|xxx+)\b/i,
  /^\s*(?:subject|body|to|from)\s*:/im,
  /\b(?:as an ai|here(?:'s| is) (?:the|your|a) (?:email|draft|message|version)|i hope this helps|feel free to (?:adjust|edit|change|customi[sz]e))\b/i,
];
const introduces = /\b[Mm]y name is (\p{Lu}\p{L}+)|\b(?:[Tt]his is|I am|I'm|I’m) (\p{Lu}\p{L}+) from\b/gu;

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** no when parts do not belong together: two greetings, two sign-offs, another writer's name or a leftover template mark. */
export function oneWriter(body: string, senderName: string): Mark {
  const brackets = (body.match(/\[[^\]\n]{1,60}\]/g) ?? []).filter((mark) => !allowed.has(mark));
  if (brackets.length || leftovers.some((mark) => mark.test(body))) return "no";

  const lines = linesIn(body).filter(Boolean);
  if (lines.filter((line) => greetingLine.test(line)).length > 1) return "no";
  const signOffs = lines.filter((line) => signOffLine.test(line));
  // "Thanks again!" before "Best wishes," is how many people end an email.
  if (signOffs.length > 2 || (signOffs.length === 2 && !/^(?:many thanks|thanks|thank you)/i.test(signOffs[0]))) return "no";

  const sender = plain(senderName).split(" ");
  const names = [...body.matchAll(introduces)].map((match) => plain(match[1] ?? match[2]));
  if (senderName.trim() && names.some((name) => !sender.includes(name))) return "no";

  const said = sentencesIn(body).map(plain).filter((sentence) => sentence.split(" ").length > 5);
  return signOffs.length === 2 || new Set(said).size < said.length ? "partly" : "yes";
}
