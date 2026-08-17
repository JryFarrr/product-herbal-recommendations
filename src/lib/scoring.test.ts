import { describe, it, expect } from "vitest";
import {
  computeGrowthRate,
  growthRateFromSnapshots,
  mentionBreadthFromSnapshots,
  hashtagSpreadFromSnapshots,
  viewsFromSnapshots,
  likesFromSnapshots,
  computeTrendScores,
  rankProducts,
} from "./scoring";

describe("computeGrowthRate", () => {
  it("scores rising engagement positively", () => {
    const now = { mentions: 10, views: 900, likes: 90, comments: 10 };
    const prev = { mentions: 5, views: 300, likes: 30, comments: 5 };
    expect(computeGrowthRate(now, prev)).toBeGreaterThan(0);
  });

  it("scores falling engagement negatively", () => {
    const now = { mentions: 2, views: 100, likes: 10, comments: 2 };
    const prev = { mentions: 10, views: 900, likes: 90, comments: 10 };
    expect(computeGrowthRate(now, prev)).toBeLessThan(0);
  });

  it("does not divide by zero when prev engagement is zero", () => {
    const now = { mentions: 1, views: 20, likes: 2, comments: 0 };
    const prev = { mentions: 0, views: 0, likes: 0, comments: 0 };
    const rate = computeGrowthRate(now, prev);
    expect(Number.isFinite(rate)).toBe(true);
  });
});

describe("growthRateFromSnapshots", () => {
  const day = (n: number) => new Date(`2026-08-${String(n).padStart(2, "0")}T00:00:00Z`);

  it("returns null with fewer than 2 snapshots", () => {
    const snapshots = [
      { snapshotDate: day(10), mentionsCount: 1, hashtagSpread: 1, viewsCount: 10, likesCount: 1, commentsCount: 0 },
    ];
    expect(growthRateFromSnapshots(snapshots, day(11))).toBeNull();
  });

  it("computes a growth rate using a 3-day window split", () => {
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 1, hashtagSpread: 1, viewsCount: 50, likesCount: 5, commentsCount: 1 },
      { snapshotDate: day(9), mentionsCount: 5, hashtagSpread: 1, viewsCount: 500, likesCount: 50, commentsCount: 10 },
    ];
    const rate = growthRateFromSnapshots(snapshots, day(11), 3);
    expect(rate).not.toBeNull();
    expect(rate).toBeGreaterThan(0);
  });
});

describe("mentionBreadthFromSnapshots", () => {
  const day = (n: number) => new Date(`2026-08-${String(n).padStart(2, "0")}T00:00:00Z`);

  it("returns null with no snapshots at all", () => {
    expect(mentionBreadthFromSnapshots([], day(11))).toBeNull();
  });

  it("returns null when every snapshot falls before the window cutoff", () => {
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 8, hashtagSpread: 1, viewsCount: 500, likesCount: 50, commentsCount: 5 },
    ];
    expect(mentionBreadthFromSnapshots(snapshots, day(11), 3)).toBeNull();
  });

  it("sums mentionsCount across snapshots inside the recent window only, ignoring older ones", () => {
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 100, hashtagSpread: 1, viewsCount: 50, likesCount: 5, commentsCount: 1 }, // outside window
      { snapshotDate: day(9), mentionsCount: 3, hashtagSpread: 1, viewsCount: 200, likesCount: 20, commentsCount: 2 }, // inside window
      { snapshotDate: day(10), mentionsCount: 4, hashtagSpread: 1, viewsCount: 250, likesCount: 25, commentsCount: 3 }, // inside window
    ];
    expect(mentionBreadthFromSnapshots(snapshots, day(11), 3)).toBe(7);
  });
});

describe("hashtagSpreadFromSnapshots", () => {
  const day = (n: number) => new Date(`2026-08-${String(n).padStart(2, "0")}T00:00:00Z`);

  it("returns null with no snapshots at all", () => {
    expect(hashtagSpreadFromSnapshots([], day(11))).toBeNull();
  });

  it("returns null when every snapshot falls before the window cutoff", () => {
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 8, hashtagSpread: 4, viewsCount: 500, likesCount: 50, commentsCount: 5 },
    ];
    expect(hashtagSpreadFromSnapshots(snapshots, day(11), 3)).toBeNull();
  });

  it("takes the MAX hashtagSpread across the recent window, not a sum", () => {
    // Two platform rows on the same recent date: 2 hashtags on one, 3 on
    // the other. A real product seen under 3 distinct category hashtags
    // should read as spread=3, not spread=5 from naively summing rows.
    const snapshots = [
      { snapshotDate: day(1), mentionsCount: 10, hashtagSpread: 5, viewsCount: 50, likesCount: 5, commentsCount: 1 }, // outside window, ignored
      { snapshotDate: day(10), mentionsCount: 3, hashtagSpread: 2, viewsCount: 200, likesCount: 20, commentsCount: 2 },
      { snapshotDate: day(10), mentionsCount: 4, hashtagSpread: 3, viewsCount: 250, likesCount: 25, commentsCount: 3 },
    ];
    expect(hashtagSpreadFromSnapshots(snapshots, day(11), 3)).toBe(3);
  });
});

describe("viewsFromSnapshots / likesFromSnapshots", () => {
  const day = (n: number) => new Date(`2026-08-${String(n).padStart(2, "0")}T00:00:00Z`);
  const snapshots = [
    { snapshotDate: day(1), mentionsCount: 1, hashtagSpread: 1, viewsCount: 900, likesCount: 90, commentsCount: 9 }, // outside window
    { snapshotDate: day(10), mentionsCount: 1, hashtagSpread: 1, viewsCount: 200, likesCount: 20, commentsCount: 2 },
  ];

  it("sums viewsCount within the recent window only", () => {
    expect(viewsFromSnapshots(snapshots, day(11), 3)).toBe(200);
  });

  it("sums likesCount within the recent window only", () => {
    expect(likesFromSnapshots(snapshots, day(11), 3)).toBe(20);
  });
});

describe("computeTrendScores", () => {
  it("returns an empty array for empty input", () => {
    expect(computeTrendScores([])).toEqual([]);
  });

  it("scores products relative to the population mean/stddev", () => {
    const scores = computeTrendScores([
      { productId: 1, growthRate: 1.0 },
      { productId: 2, growthRate: 2.0 },
      { productId: 3, growthRate: 3.0 },
    ]);
    // productId 2's growthRate equals the population mean -> z-score ~0
    const middle = scores.find((s) => s.productId === 2)!;
    expect(middle.hypeScore).toBeCloseTo(0, 5);
    // productId 3 grew fastest -> highest z-score
    const fastest = scores.find((s) => s.productId === 3)!;
    expect(fastest.hypeScore).toBeGreaterThan(middle.hypeScore);
  });

  it("does not divide by zero when every growth rate is identical", () => {
    const scores = computeTrendScores([
      { productId: 1, growthRate: 0.5 },
      { productId: 2, growthRate: 0.5 },
    ]);
    for (const s of scores) {
      expect(Number.isFinite(s.hypeScore)).toBe(true);
    }
  });
});

describe("rankProducts", () => {
  it("ranks by hypeScore descending", () => {
    const ranked = rankProducts([
      { productId: 1, hypeScore: 0.5 },
      { productId: 2, hypeScore: 2.1 },
      { productId: 3, hypeScore: -0.3 },
    ]);
    expect(ranked.map((r) => r.productId)).toEqual([2, 1, 3]);
    expect(ranked.map((r) => r.rank)).toEqual([1, 2, 3]);
  });
});
