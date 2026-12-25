export type RobotsRules = {
  allows(path: string): boolean;
  delaySeconds: number;
};

type Rule = { allow: boolean; pattern: string };
type Group = { agents: string[]; rules: Rule[]; delay: number };

export const readNothing: RobotsRules = { allows: () => false, delaySeconds: 0 };
export const readAnything: RobotsRules = { allows: () => true, delaySeconds: 0 };

function normalize(path: string): string {
  return path
    .replace(/[^\x21-\x7e]+/g, (part) => encodeURIComponent(part.toWellFormed()))
    .replace(/%[0-9a-f]{2}/gi, (code) => {
      const letter = String.fromCharCode(parseInt(code.slice(1), 16));
      return /[A-Za-z0-9._~-]/.test(letter) ? letter : code.toUpperCase();
    });
}

function matches(pattern: string, path: string): boolean {
  const toEnd = pattern.endsWith("$");
  const parts = (toEnd ? pattern.slice(0, -1) : pattern).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  if (parts.length === 1) return !toEnd || at === path.length;
  const last = parts.pop()!;
  for (const part of parts.slice(1)) {
    const found = path.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  if (toEnd) return path.length - last.length >= at && path.endsWith(last);
  return path.indexOf(last, at) >= 0;
}

export function parseRobots(text: string, product: string): RobotsRules {
  const groups: Group[] = [];
  let group: Group | null = null;
  let namingAgents = false;

  for (const rawLine of text.replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const line = rawLine.split("#", 1)[0];
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "user-agent") {
      if (!group || !namingAgents) {
        group = { agents: [], rules: [], delay: 0 };
        groups.push(group);
      }
      namingAgents = true;
      group.agents.push(value === "*" ? "*" : (/^[a-z_-]+/i.exec(value)?.[0].toLowerCase() ?? ""));
    } else if (field === "allow" || field === "disallow") {
      namingAgents = false;
      if (!group || !value) continue;
      group.rules.push({ allow: field === "allow", pattern: normalize(/^[/*]/.test(value) ? value : `/${value}`) });
    } else if (field === "crawl-delay") {
      namingAgents = false;
      const delay = Number(value);
      if (group && delay > 0) group.delay = Math.max(group.delay, delay);
    }
  }

  const named = groups.filter((item) => item.agents.includes(product.toLowerCase()));
  const chosen = named.length > 0 ? named : groups.filter((item) => item.agents.includes("*"));
  const rules = chosen.flatMap((item) => item.rules);

  return {
    delaySeconds: Math.max(0, ...chosen.map((item) => item.delay)),
    allows(path) {
      const target = normalize(path);
      let best: Rule | null = null;
      for (const rule of rules) {
        if (best && rule.pattern.length < best.pattern.length) continue;
        if (best && rule.pattern.length === best.pattern.length && !rule.allow) continue;
        if (matches(rule.pattern, target)) best = rule;
      }
      return best?.allow ?? true;
    },
  };
}
