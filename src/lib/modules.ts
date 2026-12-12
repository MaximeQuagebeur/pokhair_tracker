import { BookUser, ChartLine, Crosshair, Grid3x3, ListVideo, SearchCheck, Settings, type LucideIcon } from 'lucide-react';

export interface AppModule {
  href: string;
  label: string;
  icon: LucideIcon;
  /** `false` = shown with a "Bientôt" badge in the sidebar, not clickable. */
  enabled: boolean;
  /** Sidebar section. */
  section: ModuleSection;
}

export type ModuleSection = 'Analyse' | 'Base de données' | 'Outils';
export const MODULE_SECTIONS: ModuleSection[] = ['Analyse', 'Base de données', 'Outils'];

/** Register new modules here: the sidebar is generated from this list. */
export const MODULES: AppModule[] = [
  { href: '/dashboard', label: 'Statistiques', icon: ChartLine, enabled: true, section: 'Analyse' },
  { href: '/leakfinder', label: 'Leakfinder', icon: SearchCheck, enabled: false, section: 'Analyse' },
  { href: '/hands', label: 'Mains', icon: ListVideo, enabled: true, section: 'Base de données' },
  { href: '/players', label: 'Répertoire', icon: BookUser, enabled: true, section: 'Base de données' },
  { href: '/ranges', label: 'Ranges', icon: Grid3x3, enabled: true, section: 'Outils' },
  { href: '/hud', label: 'HUD', icon: Crosshair, enabled: false, section: 'Outils' },
];

export const SETTINGS_MODULE: AppModule = { href: '/settings', label: 'Réglages', icon: Settings, enabled: true, section: 'Outils' };
