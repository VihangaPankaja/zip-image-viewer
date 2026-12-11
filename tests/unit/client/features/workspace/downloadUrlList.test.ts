import { describe, expect, it } from "vite-plus/test";
import { readDownloadUrlList } from "../../../../../client/src/features/workspace/downloadUrlList";

function list(text: string) {
  return new File([text], "list.txt", { type: "text/plain" });
}

describe("readDownloadUrlList", () => {
  it("deduplicates trimmed UTF-8 lines without changing signed URLs", async () => {
    const signed = "https://files.example.net/Guide.pdf?sig=a%2Fb&expires=10";
    const magnet = "magnet:?xt=urn:btih:0123456789012345678901234567890123456789";
    await expect(
      readDownloadUrlList(list(`\ufeff ${signed}\r\n\r\n${magnet}\r\n${signed}\n`)),
    ).resolves.toEqual({ urls: [signed, magnet], duplicateCount: 1 });
  });

  it("refuses invalid rows, missing URLs, too many entries and binary input", async () => {
    const good = "https://files.example.net/guide.pdf";
    await expect(readDownloadUrlList(list(`${good}\nnot a link\n`))).rejects.toThrow("Line 2");
    await expect(readDownloadUrlList(list(" \n "))).rejects.toThrow("at least one");
    await expect(
      readDownloadUrlList(list(Array.from({ length: 51 }, (_, i) => `${good}?v=${i}`).join("\n"))),
    ).rejects.toThrow("50");
    const binary = new File([new Uint8Array([0xff, 0xfe, 0, 2])], "binary.txt");
    await expect(readDownloadUrlList(binary)).rejects.toThrow("UTF-8");
  });

  it("rejects over-limit input without reading the file", async () => {
    const file = list("a".repeat(512 * 1024 + 1));
    const read = vi.spyOn(file, "arrayBuffer");
    await expect(readDownloadUrlList(file)).rejects.toThrow("512 KiB");
    expect(read).not.toHaveBeenCalled();
  });
});
