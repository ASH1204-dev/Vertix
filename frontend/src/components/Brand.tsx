export function Brand({ variant = 'nav' }: { variant?: 'nav' | 'icon' | 'mono' }) {
  return <span className={'brand-text brand-' + variant} role="img" aria-label="Vertix">VERTIX</span>
}
