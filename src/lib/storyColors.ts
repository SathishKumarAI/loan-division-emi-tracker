/**
 * One hue per cause in the "where the money went" bridge, in fixed order —
 * never cycled, never reassigned by rank, so a cause keeps its colour whether
 * or not the others are present.
 *
 * Validated for colour-vision separation against both the light and dark chart
 * surfaces. The one check the dark steps cannot pass is the lightness band,
 * which every Catppuccin Mocha pastel misses; the Story page compensates with
 * direct value labels on each bar and the same figures repeated as text, so
 * identity never rests on colour alone.
 *
 * Lives outside the chart component so both it and the page legend can read it
 * without breaking fast refresh.
 */
import type { MoneyStep } from '../engine'

export const STEP_COLOR: Record<MoneyStep['key'], string> = {
  borrowed: 'var(--color-blue)',
  baseInterest: 'var(--color-peach)',
  moratorium: 'var(--color-mauve)',
  rateRises: 'var(--color-teal)',
}
