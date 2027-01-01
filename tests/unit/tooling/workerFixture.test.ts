import { expect, it, vi } from "vite-plus/test";
import { workerFixture } from "../../review/workerFixture";

it("shares concurrent and later media requests and generates audio only on demand", async () => {
  const generate = vi.fn(() => Promise.resolve("sample.mp4"));
  const media = workerFixture(generate);
  const mux = vi.fn(async () => [await media(), "sample.wav"]);
  const audio = workerFixture(mux);

  await Promise.all([media(), media()]);
  expect(mux).not.toHaveBeenCalled();
  await Promise.all([media(), audio(), audio()]);
  expect(await audio()).toEqual(["sample.mp4", "sample.wav"]);
  expect(generate).toHaveBeenCalledTimes(1);
  expect(mux).toHaveBeenCalledTimes(1);
});

it("discards both failed promises when the base encode fails", async () => {
  const generate = vi
    .fn(() => Promise.resolve("sample.mp4"))
    .mockRejectedValueOnce(new Error("encode"));
  const media = workerFixture(generate);
  const audio = workerFixture(async () => [await media(), "sample.wav"]);
  const first = audio();
  expect(audio()).toBe(first);
  await expect(first).rejects.toThrow("encode");
  expect(await audio()).toEqual(["sample.mp4", "sample.wav"]);
  expect(generate).toHaveBeenCalledTimes(2);
});
