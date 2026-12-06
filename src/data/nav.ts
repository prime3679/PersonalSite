export interface NavItem {
  href: string;
  label: string;
}

// three items fit on one line at 320px, so there is no mobile menu.
export const navItems: NavItem[] = [
  { href: '/writing/', label: 'writing' },
  { href: '/lab/', label: 'lab' },
  { href: '/about/', label: 'about' },
];
