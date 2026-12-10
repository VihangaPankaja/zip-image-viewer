import { matchesDiscoveryPattern } from "../../../../../client/src/features/workspace/discoveryPatterns";

it.each([
  ["Release-03.PDF", " release-??.pdf ", true],
  ["Release-03.PDF", "*.pdf", true],
  ["Release-003.PDF", "release-??.pdf", false],
  ["Release-03.PDF", "03.pdf", false],
  ["Release-03.PDF.zip", "*.pdf", false],
  ["report[1].pdf", "report[1].pdf", true],
  ["report1.pdf", "report[1].pdf", false],
  ["abc", "a**c", true],
  ["ac", "a*c", true],
  ["a👍c", "a?c", true],
  ["a".repeat(300), "*a".repeat(149) + "b", false],
])("matches %j against the whole pattern %j (%j)", (filename, pattern, expected) => {
  expect(matchesDiscoveryPattern(filename, pattern)).toBe(expected);
});
