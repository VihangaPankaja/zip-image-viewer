import { mediaPathQuerySchema } from "../../../../shared/contracts";
import { readStoredSetting, writeStoredSetting } from "./settingsStorage";

const READING_POSITIONS_KEY = "zip-reading-positions";

function readingPositions(): [string, string][] {
  try {
    const stored: unknown = JSON.parse(readStoredSetting(READING_POSITIONS_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter(
      (entry): entry is [string, string] =>
        Array.isArray(entry) &&
        entry.length === 2 &&
        typeof entry[0] === "string" &&
        mediaPathQuerySchema.shape.path.safeParse(entry[1]).success,
    );
  } catch {
    return [];
  }
}

export function readReadingPosition(sessionId: string): string | undefined {
  return readingPositions().find(([id]) => id === sessionId)?.[1];
}

export function saveReadingPosition(sessionId: string, path: string): void {
  const previous = readingPositions()
    .filter(([id]) => id !== sessionId)
    .slice(0, 49);
  writeStoredSetting(READING_POSITIONS_KEY, JSON.stringify([[sessionId, path], ...previous]));
}

export function getImageNavigationTarget(
  key: string,
  images: readonly string[],
  currentIndex: number,
  nextPath: string,
  previousPath: string,
): string {
  if (currentIndex === -1) {
    return "";
  }
  if (key === "ArrowRight") {
    return nextPath;
  }
  if (key === "ArrowLeft") {
    return previousPath;
  }
  if (key === "Home") {
    return images[0] ?? "";
  }
  if (key === "End") {
    return images.at(-1) ?? "";
  }
  return "";
}
