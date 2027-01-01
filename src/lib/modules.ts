import { BookUser, CalendarClock, ChartColumn, ChartLine, Crosshair, FlaskConical, Grid3x3, LayoutDashboard, ListTodo, ListVideo, Scale, SearchCheck, Settings, type LucideIcon } from 'lucide-react';

export interface AppModule {
  href: string;
  label: string;
  icon: LucideIcon;
  /** `false` = shown with a "Bientôt" badge in the sidebar, not clickable. */
  enabled: boolean;
  /** Sidebar section. */
  section: ModuleSection;
  /** Left out of the phone tab bar, which is full: reached from another page there. */
  sidebarOnly?: boolean;
}

export type ModuleSection = 'Le Lab' | 'Analyse' | 'Base de données' | 'Outils';
export const MODULE_SECTIONS: ModuleSection[] = ['Le Lab', 'Analyse', 'Base de données', 'Outils'];

export const LAB_QUEUE_HREF = '/lab/queue';

/** Register new modules here: the sidebar is generated from this list. */
export const MODULES: AppModule[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, enabled: true, section: 'Analyse' },
  { href: '/results', label: 'Résultats', icon: ChartLine, enabled: true, section: 'Analyse', sidebarOnly: true },
  { href: '/stats', label: 'Statistiques', icon: ChartColumn, enabled: true, section: 'Analyse', sidebarOnly: true },
  { href: '/leakfinder', label: 'Leakfinder', icon: SearchCheck, enabled: false, section: 'Analyse' },
  { href: '/hands', label: 'Mains', icon: ListVideo, enabled: true, section: 'Base de données' },
  { href: '/sessions', label: 'Sessions', icon: CalendarClock, enabled: true, section: 'Base de données', sidebarOnly: true },
  { href: '/players', label: 'Répertoire', icon: BookUser, enabled: true, section: 'Base de données' },
  { href: '/ranges', label: 'Ranges', icon: Grid3x3, enabled: true, section: 'Outils' },
  { href: '/ekouilab', label: 'Ekouilab', icon: Scale, enabled: true, section: 'Outils', sidebarOnly: true },
  { href: '/lab', label: 'Mes labs', icon: FlaskConical, enabled: true, section: 'Le Lab' },
  { href: LAB_QUEUE_HREF, label: 'Mains à lab', icon: ListTodo, enabled: true, section: 'Le Lab', sidebarOnly: true },
  { href: '/hud', label: 'HUD', icon: Crosshair, enabled: false, section: 'Outils' },
];

export const SETTINGS_MODULE: AppModule = { href: '/settings', label: 'Réglages', icon: Settings, enabled: true, section: 'Outils' };
