/** Outline of the crosses that form the mark. */
const PATH =
  "M4.68 1.68l.64 .64m0-.64l-.64 .64M2.68 2.68l.64 .64m0-.64l-.64 .64M3.68 2.68l.64 .64m0-.64l-.64 .64M4.68 2.68l.64 .64m0-.64l-.64 .64M5.68 2.68l.64 .64m0-.64l-.64 .64M6.68 2.68l.64 .64m0-.64l-.64 .64M2.68 3.68l.64 .64m0-.64l-.64 .64M3.68 3.68l.64 .64m0-.64l-.64 .64M5.68 3.68l.64 .64m0-.64l-.64 .64M6.68 3.68l.64 .64m0-.64l-.64 .64M1.68 4.68l.64 .64m0-.64l-.64 .64M2.68 4.68l.64 .64m0-.64l-.64 .64M4.68 4.68l.64 .64m0-.64l-.64 .64M6.68 4.68l.64 .64m0-.64l-.64 .64M7.68 4.68l.64 .64m0-.64l-.64 .64M2.68 5.68l.64 .64m0-.64l-.64 .64M3.68 5.68l.64 .64m0-.64l-.64 .64M5.68 5.68l.64 .64m0-.64l-.64 .64M6.68 5.68l.64 .64m0-.64l-.64 .64M2.68 6.68l.64 .64m0-.64l-.64 .64M3.68 6.68l.64 .64m0-.64l-.64 .64M4.68 6.68l.64 .64m0-.64l-.64 .64M5.68 6.68l.64 .64m0-.64l-.64 .64M6.68 6.68l.64 .64m0-.64l-.64 .64M4.68 7.68l.64 .64m0-.64l-.64 .64";

/** Renders the mark of the product in the current text color. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" className={className}>
      <path
        d={PATH}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.3}
        strokeLinecap="round"
      />
    </svg>
  );
}
