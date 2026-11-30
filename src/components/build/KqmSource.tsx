/** "Source: KQM Quick Guide" link shown under KQM recommendations. */
export function KqmSource({ url }: { url?: string }) {
  return url ? (
    <a className="small" href={url} target="_blank" rel="noreferrer">Source: KQM Quick Guide ↗</a>
  ) : null;
}
