export interface NavigationItem {
  href: string;
  label: string;
}

export const NAVIGATION: readonly NavigationItem[] = [
  { href: '/', label: 'Início' },
  { href: '/emitir', label: 'Emitir' },
  { href: '/notas', label: 'Notas' },
  { href: '/pendencias', label: 'Pendências' },
  { href: '/configuracoes', label: 'Configurações' },
];
