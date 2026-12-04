# Graph Engine

Tailwind does not reach inside the D3 SVG; the graph reads CSS variables from `defaults/theme.css`.

**A new d3 `.transition()` needs the reduced-motion check.** A CSS `transition: none` rule doesn't
reach d3, which ticks from a timer. Take the length from `_tweenDuration()` (0 under
`prefers-reduced-motion`) and at 0 write straight through: a zero-length d3 transition still defers
its write to the next tick.

## Testing this layer

**d3-drag v3 binds `mousedown`, not pointer events**, and registers its move/up listeners on
`event.view`. A synthetic `PointerEvent`, or a `MouseEvent` built without `view: window`, starts a
drag that can never move or end. The test then reads an unchanged store rather than failing, which
looks like the component is fine. See the `drag()` helper in
`GraphSoundRangeOverlay.svelte.spec.ts`.
