import type { BinaryVariant } from './targets.ts';

/**
 * The binary variant `startServer()` and `resolveBinary()` use when no
 * `variant` option is given: `full` in @cpajs/cpa. scripts/pack.ts rewrites
 * this line to `lite` when it packs the same code as @cpajs/cpa-lite, whose
 * optional dependencies are the lite platform packages.
 */
export const DEFAULT_VARIANT: BinaryVariant = 'full';
