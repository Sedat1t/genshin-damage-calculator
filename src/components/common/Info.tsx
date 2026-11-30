/** Small "ⓘ" that shows an explanation on hover instead of printing it on the page. */
export function Info({ text }: { text: string }) {
  return (
    <span className="info" title={text} aria-label={text}>
      ⓘ
    </span>
  );
}
