export function Brand({ variant = 'nav' }: { variant?: 'nav' | 'icon' | 'mono' }) {
  return <span className={'brand brand-' + variant} role="img" aria-label="Vertix">
    <span className="archive-seal" aria-hidden="true" lang="ja">書庫</span>
    <svg aria-hidden="true" viewBox="0 0 32 10">
      <circle cx="4.5" cy="5" r="4.5" fill="var(--signal)" />
      <path d="M11 10 16 0 21 10Z" fill="var(--ochre)" />
      <rect x="23" y=".5" width="9" height="9" fill="var(--cobalt)" />
    </svg>
    {variant !== 'icon' && <span aria-hidden="true">Vertix</span>}
  </span>
}
