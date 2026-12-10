/** Whole-filename glob with only * and ? as operators; never compiles user input as a regex. */
export function matchesDiscoveryPattern(filename: string, pattern: string): boolean {
  const parts = Array.from(pattern.trim().toLowerCase());
  const characters = Array.from(filename.toLowerCase());
  let cursor = 0;
  let token = 0;
  let star = -1;
  let starEnd = 0;

  while (cursor < characters.length) {
    if (parts[token] === "*") {
      star = token++;
      starEnd = cursor;
    } else if (parts[token] === "?" || parts[token] === characters[cursor]) {
      cursor++;
      token++;
    } else if (star !== -1) {
      // Only the latest wildcard needs replaying. Each replay consumes one more character.
      token = star + 1;
      cursor = ++starEnd;
    } else {
      return false;
    }
  }

  while (parts[token] === "*") token++;
  return token === parts.length;
}
