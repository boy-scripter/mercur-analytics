/**
 * The Mercur panels ship a prebuilt stylesheet and do not compile Tailwind classes used by plugins.
 * A class the panel does not already use (for example `gap-5` or `bg-rose-500`) has no effect, so
 * colors use Medusa UI tokens here, and layout the stylesheet lacks is set with inline styles.
 */
export interface Tone {
  readonly solid: string
  readonly soft: string
  readonly text: string
}

export const TONES = {
  green: { solid: "var(--tag-green-icon)", soft: "var(--tag-green-bg)", text: "var(--tag-green-text)" },
  red: { solid: "var(--tag-red-icon)", soft: "var(--tag-red-bg)", text: "var(--tag-red-text)" },
  purple: { solid: "var(--tag-purple-icon)", soft: "var(--tag-purple-bg)", text: "var(--tag-purple-text)" },
  blue: { solid: "var(--tag-blue-icon)", soft: "var(--tag-blue-bg)", text: "var(--tag-blue-text)" },
  neutral: { solid: "var(--tag-neutral-icon)", soft: "var(--tag-neutral-bg)", text: "var(--tag-neutral-text)" },
} as const satisfies Readonly<Record<string, Tone>>

export const CHART_COLORS = {
  grid: "var(--border-base)",
  track: "var(--tag-neutral-bg)",
  surface: "var(--bg-base)",
} as const

/** Responsive columns: as many as fit at `minWidth`, wrapping down to one on small screens. */
export function autoFitColumns(minWidth: number): { readonly gridTemplateColumns: string } {
  return { gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${minWidth}px), 1fr))` }
}
