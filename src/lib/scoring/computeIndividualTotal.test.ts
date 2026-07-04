import { describe, expect, it } from 'vitest';
import { computeIndividualTotal } from './computeIndividualTotal';

describe('computeIndividualTotal', () => {
  it('sums hits across all stand scores', () => {
    const result = computeIndividualTotal([{ hits: 8 }, { hits: 6 }, { hits: 10 }]);
    expect(result).toBe(24);
  });

  it('returns 0 for no scores', () => {
    const result = computeIndividualTotal([]);
    expect(result).toBe(0);
  });
});
