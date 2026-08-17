import { describe, it, expect } from "vitest";
import { saw } from "./saw";

describe("saw", () => {
  it("returns an empty array for no alternatives", () => {
    expect(saw([], [1], ["benefit"])).toEqual([]);
  });

  it("gives the alternative with the max value on a benefit criterion a full 1.0 on that criterion", () => {
    const result = saw(
      [
        { productId: 1, values: [10] },
        { productId: 2, values: [5] },
      ],
      [1],
      ["benefit"]
    );
    expect(result.find((r) => r.productId === 1)!.score).toBeCloseTo(1, 5);
    expect(result.find((r) => r.productId === 2)!.score).toBeCloseTo(0.5, 5);
  });

  it("gives the alternative with the min value on a cost criterion a full 1.0 on that criterion", () => {
    const result = saw(
      [
        { productId: 1, values: [50] }, // many competitors — bad
        { productId: 2, values: [10] }, // fewer competitors — good
      ],
      [1],
      ["cost"]
    );
    expect(result.find((r) => r.productId === 2)!.score).toBeCloseTo(1, 5);
    expect(result.find((r) => r.productId === 1)!.score).toBeCloseTo(0.2, 5);
  });

  it("gives a cost value of exactly 0 the perfect score without dividing by zero", () => {
    const result = saw(
      [
        { productId: 1, values: [0] },
        { productId: 2, values: [10] },
      ],
      [1],
      ["cost"]
    );
    expect(Number.isFinite(result[0].score)).toBe(true);
    expect(result.find((r) => r.productId === 1)!.score).toBeCloseTo(1, 5);
  });

  it("weighs criteria according to the given weights, not equally, when weights differ", () => {
    // Product A wins big on a heavily-weighted criterion, product B wins
    // big on a lightly-weighted one — A should come out ahead.
    const result = saw(
      [
        { productId: 1, values: [10, 1] },
        { productId: 2, values: [1, 10] },
      ],
      [0.9, 0.1],
      ["benefit", "benefit"]
    );
    expect(result.find((r) => r.productId === 1)!.score).toBeGreaterThan(result.find((r) => r.productId === 2)!.score);
  });

  it("sums to a score within [0, 1] when weights sum to 1", () => {
    const result = saw(
      [
        { productId: 1, values: [10, 2, 90] },
        { productId: 2, values: [3, 8, 5] },
      ],
      [0.34, 0.33, 0.33],
      ["benefit", "benefit", "cost"]
    );
    for (const r of result) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(1);
    }
  });
});
