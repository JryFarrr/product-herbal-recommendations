export type EngagementWindow = {
  mentions: number;
  views: number;
  likes: number;
  comments: number;
};

export type SnapshotInput = {
  snapshotDate: Date;
  mentionsCount: number;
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
