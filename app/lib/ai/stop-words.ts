// Our own stop link has the word "stop" in its address. A buyer who quotes it without ">" marks must
// never have it read back as their own request to stop, so every check here removes it first.
const OWN_STOP_LINK = /https?:\/\/[^\s<>]*\/stop\/v1\.[^\s<>]*/gi;
export const withoutOwnStopLink = (text: string): string => text.replace(OWN_STOP_LINK, "(our link)");

const NOT_NEGATED = "(?<!\\b(?:don't|do not)\\s(?:want to\\s|need to\\s|please\\s)?)";

const STOP_REQUESTS = [
  `${NOT_NEGATED}\\bun-?subscribe(?:d|\\s+me)?\\b`,
  `${NOT_NEGATED}\\bopt(?:ed|ing)?[\\s-]?out\\b`,
  `${NOT_NEGATED}\\b(?:remove|delete|erase)\\s+(?:me|us)\\b`,
  `${NOT_NEGATED}\\b(?:remove|delete|erase)\\s+(?:my|our|this)\\s+(?:\\w+\\s)?(?:e-?mails?|address|name|data|details|contacts?|information|company)\\b`,
  `${NOT_NEGATED}\\btake\\s+(?:me|us|my \\w+|our \\w+)\\s+(?:off|out|from)\\b`,
  "\\b(?:do not|don't|never|no longer|not to)\\s+(?:ever\\s+)?(?:contact|e-?mail|write(?: to)?|message|mail|text|bother)\\s+(?:me|us|again|any ?more|this address)\\b",
  "\\b(?:do not|don't|never|not to)\\s+(?:ever\\s+)?send\\s+(?:(?:me|us)\\s+)?(?:any|more|e-?mails?|mails?|messages?|this|these|such)\\b",
  "\\bno (?:more|further) (?:e-?mails?|mails?|messages?|contact|letters)\\b",
  "\\bleave (?:me|us) alone\\b",
  "\\b(?:be|get) removed\\b|\\bremove from (?:(?:the|your|this) )?(?:mailing |e-?mail )?list\\b",
  "\\b(?:do not|don't) want (?:any )?(?:more|further) (?:of )?(?:these|this|your|e-?mails?|mails?|messages?)\\b",
  "\\bquit (?:e-?mail|contact|writ|send|messag|mail|text|spam|bother)\\w*",
  "^\\s*no more\\b[\\s,]*(?:please|thanks?|thank you)?[\\s.!]*$",
  "\\bcease\\b",
  "\\b(?:off|from) (?:your|the|this) (?:mailing|e-?mail|contact|distribution) list\\b|\\boff (?:your|the|this) list\\b",
  "\\b(?:report|mark)\\w*\\b.{0,20}\\bspam\\b|\\b(?:this is|stop)\\s(?:\\w+\\s)?spam",
  "(?<!\\p{L})(?:abmelden|austragen|abbestellen|désabonner|désinscrire|desabonner|darme de baja|cancelar (?:la |mi )?suscripción|disiscriv\\p{L}*)(?!\\p{L})",
].map((pattern) => new RegExp(pattern, "iu"));

const HARMLESS_STOP = [
  /\b(?:one|non|full|bus|pit)[\s-]stop\b/gi,
  /\bstop\s+(?:by|over|off)\b/gi,
  /\bstop\s+(?:selling|producing|making|buying|ordering|using|carrying|stocking|working|manufacturing|importing|wearing|trading|offering|printing)\b(?!\s+(?:to\s+|with\s+)?(?:me|us|your?)\b)/gi,
];

const NEGATED_STOP =
  /\b(?:can't|cannot|can not|couldn't|could not|won't|will not|wouldn't|don't|do not|didn't|did not|never|not)\s+(?:(?:ever|just|really|want to|going to|able to)\s+)?stop\b/gi;

export function asksToStop(text: string): boolean {
  let plain = withoutOwnStopLink(text).replace(/[’‘`´]/g, "'").replace(/\s+/g, " ");
  if (STOP_REQUESTS.some((pattern) => pattern.test(plain))) return true;

  plain = plain.replace(NEGATED_STOP, (match, offset: number) =>
    /\b(?:you|why)\b[^.!?]{0,30}$/i.test(plain.slice(0, offset)) ? match : " ",
  );
  for (const harmless of HARMLESS_STOP) plain = plain.replace(harmless, " ");
  return /\bstop\b/i.test(plain);
}

export interface SplitReply {
  newText: string;
  earlierText: string;
}

const EARLIER_MAIL_STARTS = [
  /^\s*-{2,}\s*(?:original message|forwarded message|ursprüngliche nachricht|message d'origine|mensaje original)\s*-{2,}/i,
  /^\s*(?:on|am|le|el|il)\s.{4,200}\s(?:wrote|schrieb|a écrit|escribió|ha scritto)\b.*:\s*$/i,
];

export function splitReply(text: string, ourEarlierText = ""): SplitReply {
  const joined = withoutOwnStopLink(text)
    .replace(/\r\n?/g, "\n")
    .replace(/^(\s*(?:On|Am|Le|El|Il)\s[^\n]{4,150})\n([^\n]{0,100}(?:wrote|schrieb|a écrit|escribió|ha scritto)\b[^\n]*:)\s*$/gim, "$1 $2");
  const lines = joined.split("\n");
  const ourLines = new Set(
    ourEarlierText
      .split(/\r?\n/)
      .map(plainLine)
      .filter((line) => line.split(" ").length >= 4),
  );

  const start = lines.findIndex(
    (line, index) => EARLIER_MAIL_STARTS.some((pattern) => pattern.test(line)) || isMailHeader(lines, index),
  );
  const quotedWithMarks = /^\s*>/.test(lines.slice(start + 1).find((line) => line.trim()) ?? "");
  const newLines: string[] = [];
  const earlier: string[] = [];
  lines.forEach((line, index) => {
    const belowUnmarkedHeader = start !== -1 && index > start && !quotedWithMarks;
    const old = index === start || /^\s*>/.test(line) || ourLines.has(plainLine(line)) || belowUnmarkedHeader;
    (old ? earlier : newLines).push(line);
  });
  return { newText: newLines.join("\n").trim(), earlierText: earlier.join("\n").trim() };
}

function isMailHeader(lines: string[], index: number): boolean {
  return (
    /^\s*\*?(?:from|von|de|da):\*?\s.+$/i.test(lines[index]) &&
    lines.slice(index + 1, index + 6).some((line) => /^\s*\*?(?:sent|date|to|subject|gesendet|datum|an|betreff|envoyé|enviado|para|objet):/i.test(line))
  );
}

function plainLine(line: string): string {
  return line.toLowerCase().replace(/\s+/g, " ").trim();
}
