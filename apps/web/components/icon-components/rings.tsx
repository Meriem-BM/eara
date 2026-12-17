/** Echo: two nested open rings. */
export function Rings(props: { color: string }) {
  return (
    <g stroke={props.color} strokeWidth="8.5" strokeLinecap="round">
      <path d="M72.55 41.79A24 24 0 1 1 54.17 26.36" />
      <path d="M62.22 45.55A13 13 0 1 1 52.26 37.2" />
    </g>
  );
}
