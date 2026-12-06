import { poolExhausted } from '../utils/metrics.js';
import { poolItem } from './data-generator.js';

/**
 * Takes the n-th item of a single-use seed pool. When the pool is used up the action is skipped and
 * counted in `pool_exhausted` (a capacity signal, not a backend failure). Returns null when exhausted.
 */
export function takeFromPool(list, n) {
  const item = poolItem(list, n);
  if (item === null) poolExhausted.add(1);
  return item;
}
