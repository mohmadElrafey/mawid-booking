/** Usual pitch sizes in metres, drawn at one scale so that the choice can be seen. */
const METRES: Record<number, [number, number]> = { 5: [40, 22], 7: [58, 38], 11: [100, 62] }

export function PitchShape({ size }: { size: number }) {
  const [length, width] = METRES[size] ?? METRES[5]!
  const x = (100 - length) / 2
  const y = (62 - width) / 2
  return (
    <svg viewBox="-2 -2 104 66" className="h-7 w-11 shrink-0" fill="none" stroke="#fff" strokeWidth="3" aria-hidden="true">
      <rect x={x} y={y} width={length} height={width} fill="var(--grass)" stroke="var(--grass)" />
      <path d={`M50 ${y + 2}v${width - 4}`} />
      <circle cx="50" cy="31" r={width / 6} />
      <path d={`M${x + 2} ${31 - width / 4}h${length / 8}v${width / 2}h-${length / 8}M${x + length - 2} ${31 - width / 4}h-${length / 8}v${width / 2}h${length / 8}`} />
    </svg>
  )
}
