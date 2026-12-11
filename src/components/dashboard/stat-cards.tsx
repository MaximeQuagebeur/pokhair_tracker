import { Card } from '@/components/ui/card';
import { InfoTip } from '@/components/ui/tooltip';
import type { DashboardStats, Unit } from '@/lib/poker/stats';
import { cn, formatAmount, formatNumber, toneClass } from '@/lib/utils';

function StatLabel({ label, info }: { label: string; info: string }) {
  return (
    <span className="flex items-center gap-1 text-footnote font-medium text-muted-foreground">
      {label}
      <InfoTip content={info} />
    </span>
  );
}

function KeyStat({
  label,
  value,
  tone,
  hint,
  note,
  info,
}: {
  label: string;
  value: string;
  tone: number | null;
  hint: string;
  note?: string;
  info: string;
}) {
  return (
    <Card className="flex min-w-0 flex-col justify-center gap-0.5 px-5 py-4 max-md:px-4 max-md:py-3.5">
      <StatLabel label={label} info={info} />
      <span
        className={cn(
          'whitespace-nowrap text-[1.875rem] font-semibold leading-tight tracking-tight tabular-nums max-md:text-[1.375rem]',
          toneClass(tone),
        )}
      >
        {value}
      </span>
      <span className="truncate text-footnote text-muted-foreground">{hint}</span>
      {note && <span className="truncate text-caption tabular-nums text-tertiary">{note}</span>}
    </Card>
  );
}

function MiniStat({ label, value, info }: { label: string; value: string; info: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-0.5 bg-card px-4 py-3 max-md:px-3">
      <StatLabel label={label} info={info} />
      <span className="text-title-3 tabular-nums">{value}</span>
    </div>
  );
}

export const INFO = {
  winrate:
    'Gain moyen en big blinds pour 100 mains de cash game (bb/100). Au-dessus de 0, vous êtes gagnant. L\'All-in EV donne le même winrate en neutralisant la chance des all-in.',
  net: 'Total encaissé moins total investi, rake déduit. En €, inclut les résultats des tournois et Expresso ; en BB, uniquement le cash game.',
  roi: 'Return On Investment : bénéfice net des tournois divisé par le total des buy-ins payés. ITM = part des tournois terminés dans l\'argent.',
  vpip: 'Voluntarily Put $ In Pot : % des mains où vous mettez de l\'argent volontairement préflop (call ou relance, blindes exclues). Mesure à quel point vous jouez large.',
  pfr: 'PreFlop Raise : % des mains où vous relancez préflop. Plus il est proche du VPIP, plus votre jeu préflop est agressif.',
  threeBet: '% des fois où vous sur-relancez face à une première relance préflop, parmi toutes les occasions de le faire.',
  foldToThreeBet: 'Fold to 3-Bet : % des fois où vous vous couchez quand votre open-raise préflop est sur-relancé.',
  foldToCbet:
    'Fold to C-Bet : % des fois où vous vous couchez face au continuation bet au flop du relanceur préflop.',
  rake: 'Rake payé : rake prélevé sur les pots que vous avez remportés (au prorata de vos gains en cas de partage), cash game uniquement.',
  af: 'Aggression Factor : (mises + relances) / calls après le flop. Au-dessus de 2 = jeu agressif, en dessous de 1 = jeu passif.',
  wtsd: 'Went To ShowDown : % des flops vus que vous menez jusqu\'à l\'abattage.',
  wsd: 'Won $ at ShowDown : % des abattages que vous remportez.',
};

export type StatsMode = 'cash' | 'tournament' | 'all';

function primaryStats(stats: DashboardStats, unit: Unit, mode: StatsMode) {
  const hands = `${stats.hands.toLocaleString('fr-FR')} mains`;
  const tournaments = `${stats.tournaments.toLocaleString('fr-FR')} tournois`;
  if (mode === 'tournament') {
    return [
      {
        label: 'ROI',
        value: formatNumber(stats.roi, 1, ' %'),
        hint: `${tournaments} · ITM ${formatNumber(stats.itm, 1, ' %')}`,
        tone: stats.roi,
        info: INFO.roi,
      },
      { label: 'Gains nets', value: formatAmount(stats.net, 'eur'), hint: hands, tone: stats.net, info: INFO.net },
    ];
  }
  const net = unit === 'eur' ? stats.net : stats.netBB;
  const rake = unit === 'eur' ? formatAmount(stats.rake, 'eur') : formatAmount(Math.round(stats.rakeBB * 10) / 10, 'bb');
  return [
    {
      label: mode === 'all' ? 'Winrate cash' : 'Winrate',
      value: formatNumber(stats.winrate, 2, ' bb/100'),
      hint: `All-in EV : ${formatNumber(stats.evWinrate, 2, ' bb/100')}`,
      tone: stats.winrate,
      info: INFO.winrate,
    },
    {
      label: 'Gains nets',
      value: formatAmount(net, unit),
      hint: mode === 'all' && unit === 'eur' ? `${hands} · ${tournaments}` : hands,
      note: `Rake payé : ${rake} (${formatNumber(stats.rakePer100, 2, ' bb/100')})`,
      tone: net,
      info: `${INFO.net} ${INFO.rake}`,
    },
  ];
}

/** Headline results, then the playing habits on a hairline grid. */
export function StatCards({ stats, unit, mode }: { stats: DashboardStats; unit: Unit; mode: StatsMode }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2.4fr)]">
      {primaryStats(stats, unit, mode).map((s) => (
        <KeyStat key={s.label} {...s} />
      ))}
      <Card className="col-span-2 grid grid-cols-4 gap-px overflow-hidden bg-separator lg:col-span-1 xl:grid-cols-8">
        <MiniStat label="VPIP" value={formatNumber(stats.vpip, 1, ' %')} info={INFO.vpip} />
        <MiniStat label="PFR" value={formatNumber(stats.pfr, 1, ' %')} info={INFO.pfr} />
        <MiniStat label="3Bet" value={formatNumber(stats.threeBet, 1, ' %')} info={INFO.threeBet} />
        <MiniStat label="F3Bet" value={formatNumber(stats.foldToThreeBet, 1, ' %')} info={INFO.foldToThreeBet} />
        <MiniStat label="FCBet" value={formatNumber(stats.foldToCbet, 1, ' %')} info={INFO.foldToCbet} />
        <MiniStat label="AF" value={formatNumber(stats.af, 2)} info={INFO.af} />
        <MiniStat label="WTSD" value={formatNumber(stats.wtsd, 1, ' %')} info={INFO.wtsd} />
        <MiniStat label="W$SD" value={formatNumber(stats.wsd, 1, ' %')} info={INFO.wsd} />
      </Card>
    </div>
  );
}
