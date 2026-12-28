import { describe, expect, it, vi } from "vitest";
import { cachedCounts } from "./signup-counts";

describe("cachedCounts", () => {
  const setup = () => {
    let now = new Date("2026-12-28T12:00:00Z");
    const count = vi.fn(async () => new Map([["conf", 3]]));
    const get = cachedCounts(count, 60_000, () => now);
    return { count, get, advance: (ms: number) => (now = new Date(now.getTime() + ms)) };
  };

  it("reuses counts until they are older than the TTL", async () => {
    const { count, get, advance } = setup();
    const first = await get();
    expect(first).toEqual({
      counts: new Map([["conf", 3]]),
      countedAt: new Date("2026-12-28T12:00:00Z"),
    });
    advance(59_999);
    expect(await get()).toBe(first);
    expect(count).toHaveBeenCalledTimes(1);
    advance(1);
    await get();
    expect(count).toHaveBeenCalledTimes(2);
  });

  it("lets concurrent callers share one count", async () => {
    const { count, get } = setup();
    const [a, b] = await Promise.all([get(), get()]);
    expect(a).toBe(b);
    expect(count).toHaveBeenCalledTimes(1);
  });

  it("doesn't keep a failed count", async () => {
    const { count, get } = setup();
    count.mockRejectedValueOnce(new Error("down"));
    await expect(get()).rejects.toThrow("down");
    expect(await get()).toMatchObject({ counts: new Map([["conf", 3]]) });
    expect(count).toHaveBeenCalledTimes(2);
  });
});
