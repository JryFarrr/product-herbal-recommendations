export type EngagementWindow = {
  mentions: number;
  views: number;
  likes: number;
  comments: number;
};

export type SnapshotInput = {
  snapshotDate: Date;
  mentionsCount: number;
  hashtagSpread: number;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
};

const GROWTH_FLOOR = 10;
const STDDEV_EPSILON = 0.01;

function engagementTotal(w: EngagementWindow): number {
  return w.views + w.likes + w.comments;
}

export function computeGrowthRate(nowWindow: EngagementWindow, prevWindow: EngagementWindow): number {
  const now = engagementTotal(nowWindow);
  const prev = engagementTotal(prevWindow);
  return (now - prev) / Math.max(prev, GROWTH_FLOOR);
}

function sumWindow(rows: SnapshotInput[]): EngagementWindow {
  return rows.reduce(
    (acc, r) => ({
      mentions: acc.mentions + r.mentionsCount,
      views: acc.views + r.viewsCount,
      likes: acc.likes + r.likesCount,
      comments: acc.comments + r.commentsCount,
    }),
    { mentions: 0, views: 0, likes: 0, comments: 0 }
  );
}

export function growthRateFromSnapshots(
  snapshots: SnapshotInput[],
  referenceDate: Date,
  windowDays = 3
): number | null {
  if (snapshots.length < 2) return null;

  const cutoff = new Date(referenceDate);
  cutoff.setDate(cutoff.getDate() - windowDays);

  const nowWindow = snapshots.filter((s) => s.snapshotDate >= cutoff);
  const prevWindow = snapshots.filter((s) => s.snapshotDate < cutoff);
  if (nowWindow.length === 0 || prevWindow.length === 0) return null;

  return computeGrowthRate(sumWindow(nowWindow), sumWindow(prevWindow));
}

function sumInWindow(
  snapshots: SnapshotInput[],
  referenceDate: Date,
  field: keyof EngagementWindow,
  windowDays: number
): number | null {
  if (snapshots.length === 0) return null;

  const cutoff = new Date(referenceDate);
  cutoff.setDate(cutoff.getDate() - windowDays);

  const nowWindow = snapshots.filter((s) => s.snapshotDate >= cutoff);
  if (nowWindow.length === 0) return null;

  return sumWindow(nowWindow)[field];
}

/**
 * "Trend breadth": total distinct mentions in the recent window (same
 * cutoff as growthRateFromSnapshots) — how many separate posts talk about
 * the product, not how much engagement one viral post generated. A product
 * with 50 different creators posting is a more robust trend than one post
 * with equivalent view count. Collected via mentions_count all along but,
 * until now, never fed into any score.
 */
export function mentionBreadthFromSnapshots(snapshots: SnapshotInput[], referenceDate: Date, windowDays = 3): number | null {
  return sumInWindow(snapshots, referenceDate, "mentions", windowDays);
}

export function viewsFromSnapshots(snapshots: SnapshotInput[], referenceDate: Date, windowDays = 3): number | null {
  return sumInWindow(snapshots, referenceDate, "views", windowDays);
}

export function likesFromSnapshots(snapshots: SnapshotInput[], referenceDate: Date, windowDays = 3): number | null {
  return sumInWindow(snapshots, referenceDate, "likes", windowDays);
}

/**
 * "Hashtag spread": the widest hashtag coverage observed in the recent
 * window — the MAX across rows, not a sum. One product mentioned only
 * under #jamu vs. another mentioned under #jamu, #herbal, and
 * #obatherbal have very different market reach even with identical
 * engagement — but summing across (product, platform) rows would let
 * the same real spread get double-counted just for having two platform
 * rows on one date, so this takes the broadest single observation
 * instead. Bounded by the fixed category-hashtag list (see
 * src/lib/hashtags.ts), so realistically 1-5.
 */
export function hashtagSpreadFromSnapshots(
  snapshots: SnapshotInput[],
  referenceDate: Date,
  windowDays = 3
): number | null {
  if (snapshots.length === 0) return null;

  const cutoff = new Date(referenceDate);
  cutoff.setDate(cutoff.getDate() - windowDays);

  const nowWindow = snapshots.filter((s) => s.snapshotDate >= cutoff);
  if (nowWindow.length === 0) return null;

  return Math.max(...nowWindow.map((s) => s.hashtagSpread));
}

export function computeTrendScores(
  growthRates: { productId: number; growthRate: number }[]
): { productId: number; hypeScore: number }[] {
  if (growthRates.length === 0) return [];

  const values = growthRates.map((g) => g.growthRate);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  const stddev = Math.sqrt(variance);

  return growthRates.map((g) => ({
    productId: g.productId,
    hypeScore: (g.growthRate - mean) / Math.max(stddev, STDDEV_EPSILON),
  }));
}

export function rankProducts(
  scores: { productId: number; hypeScore: number }[]
): { productId: number; hypeScore: number; rank: number }[] {
  return [...scores]
    .sort((a, b) => b.hypeScore - a.hypeScore)
    .map((s, i) => ({ ...s, rank: i + 1 }));
}
