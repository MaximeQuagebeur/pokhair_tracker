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

const AVATAR_SIZES = { sm: 'size-7 text-xs', md: 'size-9 text-sm', lg: 'size-14 text-xl' } as const;

/** Initial of the player, in the colour of his tag. */
export function PlayerAvatar({
  name,
  tag,
  size = 'sm',
}: {
  name: string;
  tag?: Pick<PlayerTag, 'color'>;
  size?: keyof typeof AVATAR_SIZES;
}) {
  const color = tag ? (TAG_COLORS[tag.color] ?? TAG_COLORS.gray) : null;
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold uppercase',
        AVATAR_SIZES[size],
        !color && 'bg-fill-tertiary text-muted-foreground',
      )}
      style={color ? { backgroundColor: color.bg, color: color.fg } : undefined}
    >
      {[...name][0] ?? '?'}
    </span>
  );
}
