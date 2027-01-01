import { InfoTip } from '@/components/ui/tooltip';
import type { Metric } from '@/lib/poker/metrics';
import type { DashboardStats } from '@/lib/poker/stats';
import { cn, formatNumber, toneClass } from '@/lib/utils';

function StatLabel({ label, info }: { label: string; info: string }) {
  return (
    <span className="flex items-center gap-1 text-footnote font-medium text-muted-foreground">
      {label}
      <InfoTip content={info} />
    </span>
  );
}

function MiniStat({ label, value, info }: { label: string; value: string; info: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-0.5 px-4 py-2 max-md:pr-1">
      <StatLabel label={label} info={info} />
      <span className="whitespace-nowrap text-title-3 tabular-nums max-md:text-callout max-md:font-semibold">{value}</span>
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

/** Playing habits, spread over their container. */
export function HabitStats({ stats }: { stats: DashboardStats }) {
  return (
    <div className="grid flex-1 grid-cols-2 pb-2 max-xl:grid-cols-4">
      <MiniStat label="VPIP" value={formatNumber(stats.vpip, 1, ' %')} info={INFO.vpip} />
      <MiniStat label="PFR" value={formatNumber(stats.pfr, 1, ' %')} info={INFO.pfr} />
      <MiniStat label="3Bet" value={formatNumber(stats.threeBet, 1, ' %')} info={INFO.threeBet} />
      <MiniStat label="F3Bet" value={formatNumber(stats.foldToThreeBet, 1, ' %')} info={INFO.foldToThreeBet} />
      <MiniStat label="FCBet" value={formatNumber(stats.foldToCbet, 1, ' %')} info={INFO.foldToCbet} />
      <MiniStat label="AF" value={formatNumber(stats.af, 2)} info={INFO.af} />
      <MiniStat label="WTSD" value={formatNumber(stats.wtsd, 1, ' %')} info={INFO.wtsd} />
      <MiniStat label="W$SD" value={formatNumber(stats.wsd, 1, ' %')} info={INFO.wsd} />
    </div>
  );
}

const METRIC_INFO: Record<string, string> = {
  net: INFO.net,
  winrate: INFO.winrate,
  evWinrate: 'Winrate en remplaçant le résultat des all-in par votre équité dans le pot.',
  netEv: 'Gains attendus : le résultat des all-in avant la river est remplacé par votre équité dans le pot.',
  netPerHour: 'Gain moyen par heure de cash game, pauses entre les sessions exclues.',
  handsPerHour: 'Mains de cash game par heure, toutes tables confondues.',
  rake: INFO.rake,
  netShowdown: 'Gains des mains de cash game allées jusqu’à l’abattage.',
  netNonShowdown: 'Gains des mains de cash game terminées sans abattage.',
  mainLimit: 'Limite de cash game la plus jouée.',
  roi: INFO.roi,
  itm: INFO.roi,
};

/** Key figures in a row. `lead`: the first one is the headline. */
export function MetricRow({ metrics, lead, className }: { metrics: Metric[]; lead?: boolean; className?: string }) {
  return (
    <dl className={cn('flex flex-wrap items-end gap-x-8 gap-y-3 max-md:grid max-md:grid-cols-2 max-md:gap-x-4', className)}>
      {metrics.map((metric, i) => (
        <div key={metric.key} className={cn('min-w-0', lead && i === 0 && 'max-md:col-span-2')}>
          <dt className="label-caps flex items-center gap-1">
            {metric.label}
            {METRIC_INFO[metric.key] && <InfoTip content={METRIC_INFO[metric.key]} />}
          </dt>
          <dd className={cn('whitespace-nowrap font-semibold tabular-nums', lead && i === 0 ? 'text-[1.75rem] leading-tight tracking-tight' : 'text-[1.0625rem] leading-snug', toneClass(metric.tone))}>
            {metric.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
