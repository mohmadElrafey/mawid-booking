/** Chalk lines of a pitch, stretched over the evening: halfway line, centre circle and both boxes. */
export function PitchMarkings() {
  return (
    <div className="markings" aria-hidden="true">
      <i className="marking-box" />
      <i className="marking-goal" />
      <i className="marking-half" />
      <i className="marking-circle" />
      <i className="marking-box" data-end />
      <i className="marking-goal" data-end />
    </div>
  )
}
