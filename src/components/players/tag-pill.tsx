import {
  Bookmark,
  CircleHelp,
  Crown,
  Eye,
  Flag,
  Ghost,
  Lightbulb,
  Shield,
  Skull,
  Snowflake,
  Star,
  Target,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { TAG_COLORS, type PlayerTag, type TagIcon } from '@/lib/annotations';
import type { PlayerTag as AutoTag, PlayerTagEvaluation } from '@/lib/poker/player-tagging';
import { cn } from '@/lib/utils';

export const TAG_ICON_COMPONENTS: Record<TagIcon, LucideIcon> = {
  skull: Skull,
  crown: Crown,
  snowflake: Snowflake,
  target: Target,
  shield: Shield,
  zap: Zap,
  ghost: Ghost,
  bookmark: Bookmark,
  flag: Flag,
  star: Star,
  eye: Eye,
  help: CircleHelp,
  lightbulb: Lightbulb,
};

interface TagPillProps {
  tag: Pick<PlayerTag, 'name' | 'color' | 'icon'>;
  size?: 'sm' | 'md';
  className?: string;
}

/** Coloured tag badge: icon + name. */
export function TagPill({ tag, size = 'sm', className }: TagPillProps) {
  const color = TAG_COLORS[tag.color] ?? TAG_COLORS.gray;
  const Icon = TAG_ICON_COMPONENTS[tag.icon] ?? Skull;
  return (
    <span
      className={cn(
        'inline-flex max-w-full shrink-0 items-center gap-1 rounded-full font-semibold leading-none',
        size === 'sm' ? 'h-5 px-2 text-[11px]' : 'h-7 px-3 text-xs',
        className,
      )}
      style={{ backgroundColor: color.bg, color: color.fg }}
    >
      <Icon className={cn('shrink-0', size === 'sm' ? 'size-3' : 'size-3.5')} strokeWidth={2.5} />
      <span className="truncate">{tag.name}</span>
    </span>
  );
}

/** Short name and colour of the automatic profiles. */
export const PROFILE_LOOKS: Record<AutoTag, { name: string; color: string }> = {
  UNKNOWN: { name: 'Inconnu', color: '#8a8a8a' },
  REC_PASSIVE: { name: 'Réc. passif', color: '#f0c541' },
  REC_AGGRO: { name: 'Réc. agressif', color: '#f58f45' },
  NIT: { name: 'Nit', color: '#5a9cf5' },
  REG_PASSIVE: { name: 'Rég. passif', color: '#4cc381' },
  REG_SOLID: { name: 'Rég. solide', color: '#ee6a6a' },
  REG_AGGRO: { name: 'Rég. agressif', color: '#a685f7' },
};

/** In display order, from the weakest players to the strongest. */
export const PROFILE_ORDER: readonly AutoTag[] = ['REC_PASSIVE', 'REC_AGGRO', 'NIT', 'REG_PASSIVE', 'REG_SOLID', 'REG_AGGRO', 'UNKNOWN'];

/** Coloured dot of a profile: a ring while the sample is too small to confirm it. */
export function ProfileDot({ evaluation, className }: { evaluation: PlayerTagEvaluation; className?: string }) {
  const { color } = PROFILE_LOOKS[evaluation.effectiveTag];
  const provisional = evaluation.source === 'AUTO' && evaluation.autoConfidence === 'PROVISIONAL';
  return (
    <span
      aria-hidden
      className={cn('size-3.5 shrink-0 rounded-full', className)}
      style={provisional ? { boxShadow: `inset 0 0 0 2.5px ${color}` } : { backgroundColor: color }}
    />
  );
}

/** Automatic profile of a player: dot and name. */
export function ProfileLabel({ evaluation }: { evaluation: PlayerTagEvaluation }) {
  const { effectiveTag, source, autoConfidence, advice, stats } = evaluation;
  const provisional = source === 'AUTO' && autoConfidence === 'PROVISIONAL';
  const hands = `${stats.handsNoHU.toLocaleString('fr-FR')} main${stats.handsNoHU > 1 ? 's' : ''}`;
  return (
    <span
      title={`${advice.profileName}${provisional ? ' · provisoire' : ''} · ${hands}`}
      className={cn('inline-flex shrink-0 items-center gap-2 whitespace-nowrap align-middle', effectiveTag === 'UNKNOWN' ? 'text-muted-foreground' : 'text-foreground')}
    >
      <ProfileDot evaluation={evaluation} />
      {PROFILE_LOOKS[effectiveTag].name}
    </span>
  );
}

const AVATAR_SIZES = { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-14 text-xl' } as const;

/** Initial of the player, tinted with the colour of his profile. */
export function PlayerAvatar({ name, profile, size = 'sm' }: { name: string; profile: AutoTag; size?: keyof typeof AVATAR_SIZES }) {
  const { color } = PROFILE_LOOKS[profile];
  return (
    <span
      aria-hidden
      className={cn('flex shrink-0 items-center justify-center rounded-full font-semibold uppercase text-foreground', AVATAR_SIZES[size])}
      style={{ backgroundColor: `color-mix(in srgb, ${color} 32%, transparent)` }}
    >
      {[...name][0] ?? '?'}
    </span>
  );
}
