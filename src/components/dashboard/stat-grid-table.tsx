import type { CSSProperties } from 'react';
import { FloatingTip, InfoTip } from '@/components/ui/tooltip';
import { GRID_COLUMNS, GRID_GROUPS, LOW_SAMPLE, MIN_SAMPLE, STAT_DEFS, type GridTab, type StatCell, type StatLevel, type StatRow } from '@/lib/poker/stat-grid';
import { cn, signed } from '@/lib/utils';

const decimal = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export const LEVEL_CLASS: Record<StatLevel, string> = {
  [-2]: 'text-chart-showdown',
  [-1]: 'text-chart-showdown/70',
  0: '',
  1: 'text-negative/70',
  2: 'text-negative',
};
const levelText = (level: StatLevel, subject: string) =>
  `${subject} ${level === 0 ? 'dans la moyenne' : `${Math.abs(level) === 2 ? 'nettement ' : ''}${level < 0 ? 'en dessous' : 'au-dessus'}`}.`;

const COLUMN_INFO: Record<string, string> = {
  'preflop.IP': 'En position : plus aucun joueur en jeu ne parlera après toi postflop.',
  'preflop.OOP': 'Hors de position : au moins un joueur en jeu parlera après toi postflop.',
  'postflop.Total': 'Pour les stats liées au c-bet, le total est celui de la street principale (flop pour un c-bet, turn pour un c-bet retardé). Les autres additionnent toutes les streets.',
  'postflop.IP': 'En position : tu parles en dernier parmi les joueurs encore en jeu. Même périmètre que le total.',
  'postflop.OOP': 'Hors de position : au moins un joueur parle après toi. Même périmètre que le total.',
};

function rangeText([low, high]: [number, number], factor?: boolean) {
  // Close or small bounds need the decimal to stay readable ("2,1–3,4 %").
  const precise = factor || high < 10 || high - low < 3;
  const format = (n: number) => (precise ? decimal : integer).format(n);
  return `${format(low)}–${format(high)}${factor ? '' : ' %'}`;
}

/** Counts behind a figure and how it compares. `subject`: whose figure it is. */
export function CellTip({ cell, factor, subject = 'Tu es' }: { cell: StatCell; factor?: boolean; subject?: 'Tu es' | 'Il est' }) {
  return (
    <div className="tabular-nums">
      <div className="font-semibold">
        {factor ? `${integer.format(cell.done)} mises et relances / ${integer.format(cell.total - cell.done)} calls` : `${integer.format(cell.done)}/${integer.format(cell.total)}`}
      </div>
      {cell.range ? (
        <>
          <div className="text-muted-foreground">Tes adversaires : {rangeText(cell.range, factor)}</div>
          <div className={LEVEL_CLASS[cell.level]}>{levelText(cell.level, subject)}</div>
          {cell.total < LOW_SAMPLE && <div className="text-muted-foreground">Échantillon faible, à confirmer.</div>}
        </>
      ) : (
        <div className="text-muted-foreground">
          {cell.total < MIN_SAMPLE ? `Moins de ${MIN_SAMPLE} occasions : pas de comparaison.` : 'Pas assez d’adversaires dans cette situation pour comparer.'}
        </div>
      )}
    </div>
  );
}

function ValueCell({ cell, factor, total }: { cell: StatCell; factor?: boolean; total: boolean }) {
  if (cell.value === null) return <span className="px-2 text-tertiary">–</span>;
  return (
    <FloatingTip content={<CellTip cell={cell} factor={factor} />} className="cursor-default px-2 py-1">
      <span
        className={cn(
          total ? '' : cell.total < LOW_SAMPLE ? 'text-muted-foreground' : 'text-foreground/85',
          cell.total < LOW_SAMPLE && 'underline decoration-dotted decoration-from-font underline-offset-4',
          LEVEL_CLASS[cell.level],
        )}
      >
        {decimal.format(cell.value)}
      </span>
    </FloatingTip>
  );
}

/**
 * Desktop: the rows spread over the height of the window (header and category titles deducted), within comfortable
 * bounds: beyond, the table scrolls under its header. Both tabs follow the longest one, to keep the same spacing.
 */
const ROW_SIZING = {
  '--rows': GRID_GROUPS.postflop.reduce((n, g) => n + g.stats.length, 0),
  '--groups': GRID_GROUPS.postflop.length,
} as CSSProperties;
const ROW = 'h-9 md:h-[clamp(27px,calc((100cqh_-_36px_-_var(--groups)*42px)/var(--rows)),42px)]';
const HEAD = 'label-caps h-9 whitespace-nowrap border-b px-2 text-right';
/** Stays in place while the figures scroll sideways on a phone. */
const STICKY = 'max-md:sticky max-md:left-0 max-md:z-10 max-md:bg-background';

/** Definition kept out of the way: shown on hover or focus of the line (always there on phones, which have no hover). */
function Definition({ content, className }: { content: string; className?: string }) {
  return (
    <span className={cn('inline-flex transition-opacity focus-within:opacity-100 group-hover:opacity-100 md:opacity-0', className)}>
      <InfoTip content={content} />
    </span>
  );
}

function NetBadge({ net }: { net: number | null }) {
  if (net === null) return <span className="text-tertiary">–</span>;
  return (
    <span
      className={cn(
        'inline-block min-w-14 rounded px-1.5 text-center leading-5',
        net > 0 ? 'bg-emerald-700 text-white' : net < 0 ? 'bg-red-700 text-white' : 'bg-fill-secondary',
      )}
    >
      {signed(decimal.format(net), net)}
    </span>
  );
}

function ColumnHead({ label, info }: { label: string; info?: string }) {
  return (
    <th scope="col" className={cn(HEAD, 'group')}>
      <span className="relative">
        {/* Out of the flow: the label stays aligned with its figures. */}
        {info && <Definition content={info} className="absolute right-full top-1/2 mr-1 -translate-y-1/2 max-md:mr-2" />}
        {label}
      </span>
    </th>
  );
}

export function StatGridTable({ tab, groups }: { tab: GridTab; groups: { label: string; rows: StatRow[] }[] }) {
  const columns = GRID_COLUMNS[tab];
  return (
    <div className="overflow-x-auto md:min-h-0 md:flex-1 md:overflow-auto md:[container-type:size]">
      <table style={ROW_SIZING} className="w-full min-w-[820px] table-fixed border-separate border-spacing-0 text-footnote font-bold tabular-nums md:min-w-[760px]">
        <colgroup>
          <col className="w-[190px] md:w-[24%]" />
          {columns.map((c) => (
            <col key={c} />
          ))}
          <col />
        </colgroup>
        <thead className="md:sticky md:top-0 md:z-10 md:bg-background">
          <tr>
            <th scope="col" className={cn(HEAD, 'text-left', STICKY)}>
              Stat
            </th>
            {columns.map((c) => (
              <ColumnHead key={c} label={c} info={COLUMN_INFO[`${tab}.${c}`]} />
            ))}
            <ColumnHead label="bb/100" info="Ce que rapportent les mains où tu as fait cette action, pour 100 mains jouées (cash game)." />
          </tr>
        </thead>
        {groups.map(({ label, rows }) => (
          <tbody key={label}>
            <tr>
              <th scope="colgroup" colSpan={columns.length + 2} className="h-[42px] p-0 pb-1.5 text-left align-bottom text-title-3 font-bold text-muted-foreground">
                <span className="sticky left-0 px-2">{label}</span>
              </th>
            </tr>
            {rows.map(({ key, cells, net: exact }) => {
              // Rounded first: no "-0,0".
              const net = exact === null ? null : Math.round(exact * 10) / 10 || 0;
              const { label: name, info, factor } = STAT_DEFS[key];
              return (
                <tr key={key} className={cn('group transition-colors hover:bg-fill-quaternary', ROW)}>
                  <th scope="row" className={cn('whitespace-nowrap rounded-l-md px-2 text-left font-bold', STICKY)}>
                    <span className="inline-flex items-center gap-1.5">
                      {name}
                      <Definition content={info} />
                    </span>
                  </th>
                  {cells.map((cell, c) => (
                    <td key={columns[c]} className="text-right">
                      <ValueCell cell={cell} factor={factor} total={c === 0} />
                    </td>
                  ))}
                  <td className="rounded-r-md px-2 text-right">
                    <NetBadge net={net} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

export function StatGridLegend({ opponents }: { opponents: number }) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-5 gap-y-1 px-1 text-caption text-muted-foreground">
      <span className="underline decoration-dotted decoration-from-font underline-offset-4">Échantillon faible</span>
      <span className={LEVEL_CLASS[-2]}>Moins que tes adversaires</span>
      <span className={LEVEL_CLASS[2]}>Plus que tes adversaires</span>
      <span className="inline-flex items-center gap-1">
        {integer.format(opponents)} adversaires
        <InfoTip content="La fourchette couvre la moitié centrale de tes adversaires, toutes dates confondues, pour la room, le jeu et la limite choisis. La couleur est plus vive quand tu sors des 80 % du milieu." />
      </span>
    </div>
  );
}
