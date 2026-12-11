const PRODUCT = "ZipImageViewer";
export const CRAWL_USER_AGENT = `${PRODUCT}/1.0`;

type Rule = { allow: boolean; path: string };
type Group = { agents: string[]; rules: Rule[]; delay: number };

function normalizedPath(value: string) {
  return value
    .replace(/[^\x20-\x7E]/gu, (character) => encodeURIComponent(character))
    .replace(/%([\da-f]{2})/gi, (_, octet: string) => {
      const character = String.fromCharCode(Number.parseInt(octet, 16));
      return /^[\w.~-]$/.test(character) ? character : `%${octet.toUpperCase()}`;
    });
}

// Full match for terminal "$", prefix match otherwise. No untrusted regular expressions.
function pathMatches(path: string, pattern: string) {
  const requiredEnd = pattern.endsWith("$");
  const parts = (requiredEnd ? pattern.slice(0, -1) : pattern).split("*");
  const first = parts[0] ?? "";
  if (!path.startsWith(first)) return false;
  if (parts.length === 1) return !requiredEnd || path === first;
  const last = requiredEnd ? (parts.pop() ?? "") : "";
  if (!path.endsWith(last)) return false;
  const end = path.length - last.length;
  let position = first.length;
  for (const part of parts.slice(1)) {
    const index = path.indexOf(part, position);
    if (index < 0) return false;
    position = index + part.length;
  }
  return position <= end;
}

function parseGroups(input: string) {
  const groups: Group[] = [];
  let group: Group = { agents: [], rules: [], delay: 0 };
  let used = false;
  for (const line of input.split(/\r?\n/)) {
    const uncommented = line.split("#", 1)[0] ?? "";
    const colon = uncommented.indexOf(":");
    if (colon < 0) continue;
    const key = uncommented.slice(0, colon).trim().toLowerCase();
    const value = uncommented.slice(colon + 1).trim();
    if (key === "user-agent") {
      if (used) {
        groups.push(group);
        group = { agents: [], rules: [], delay: 0 };
        used = false;
      }
      if (value) group.agents.push(value.toLowerCase());
    } else if (group.agents.length && (key === "allow" || key === "disallow")) {
      used = true;
      if (value.startsWith("/"))
        group.rules.push({ allow: key === "allow", path: normalizedPath(value) });
    } else if (group.agents.length && key === "crawl-delay" && /^\d+(?:\.\d+)?$/.test(value)) {
      used = true;
      group.delay = Math.max(group.delay, Number(value) * 1000);
    }
  }
  return [...groups, group];
}

export function crawlRobotsPolicy(input: string) {
  const groups = parseGroups(input);
  const specific = groups.filter((group) => group.agents.includes(PRODUCT.toLowerCase()));
  const applicable = specific.length
    ? specific
    : groups.filter((group) => group.agents.includes("*"));
  const rules = applicable.flatMap((group) => group.rules);
  if (rules.length > 256 || rules.some(({ path }) => path.length > 512))
    throw new Error("The robots policy exceeds the supported rule limits.");
  rules.sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  const delay = applicable.reduce((current, group) => Math.max(current, group.delay), 0);
  return {
    delay,
    allows: (url: URL) => {
      const target = normalizedPath(url.pathname + url.search);
      return rules.find((rule) => pathMatches(target, rule.path))?.allow ?? true;
    },
  };
}
