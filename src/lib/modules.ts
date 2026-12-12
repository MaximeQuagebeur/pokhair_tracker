import { BookUser, ChartLine, Crosshair, Grid3x3, ListVideo, SearchCheck, Settings, type LucideIcon } from 'lucide-react';

export interface AppModule {
  href: string;
  label: string;
  icon: LucideIcon;
  /** `false` = listed under "Bientôt" in the sidebar, not clickable. */
  enabled: boolean;
}

/** Register new modules here: the sidebar is generated from this list. */
export const MODULES: AppModule[] = [
  { href: '/dashboard', label: 'Statistiques', icon: ChartLine, enabled: true },
  { href: '/hands', label: 'Mains', icon: ListVideo, enabled: true },
  { href: '/players', label: 'Répertoire', icon: BookUser, enabled: true },
  { href: '/ranges', label: 'Ranges', icon: Grid3x3, enabled: true },
  { href: '/leakfinder', label: 'Leakfinder', icon: SearchCheck, enabled: false },
  { href: '/hud', label: 'HUD', icon: Crosshair, enabled: false },
];

export const SETTINGS_MODULE: AppModule = { href: '/settings', label: 'Réglages', icon: Settings, enabled: true };
