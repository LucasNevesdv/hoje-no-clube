import { expect, test } from 'vitest';
import { task024LimitMs, task024WithinLimit } from '../helpers/task024-c5-limits.js';

test('TASK-024 classifies exact and just-over daily/monthly thresholds without rounding', () => {
  expect(task024LimitMs('daily', 0)).toBe(1_500);
  expect(task024LimitMs('month_end_1', 0)).toBe(1_500);
  expect(task024LimitMs('rollover_1', 0)).toBe(1_500);
  expect(task024LimitMs('month_end_1', 1)).toBe(10_000);
  expect(task024LimitMs('rollover_1', 1)).toBe(10_000);
  expect(task024WithinLimit(1_500, 'daily', 0)).toBe(true);
  expect(task024WithinLimit(1_500.001, 'daily', 0)).toBe(false);
  expect(task024WithinLimit(1_500.001, 'month_end_1', 0)).toBe(false);
  expect(task024WithinLimit(10_000, 'month_end_1', 1)).toBe(true);
  expect(task024WithinLimit(10_000.001, 'month_end_1', 1)).toBe(false);
  expect(task024WithinLimit(10_000, 'rollover_2', 1)).toBe(true);
  expect(task024WithinLimit(10_000.001, 'rollover_2', 1)).toBe(false);
  expect(task024WithinLimit(Number.NaN, 'daily', 0)).toBe(false);
});
