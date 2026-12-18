import { CalendarDays, Receipt, TrendingUp, Wallet } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import { formatCurrency, type Stats } from '@/lib/tracker'

interface StatsCardsProps {
  stats: Stats | null
  loading: boolean
}

function SkeletonLine({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded bg-muted', className)} />
}

export function StatsCards({ stats, loading }: StatsCardsProps) {
  const top = stats?.byCategory[0]
  const topShare = stats && stats.total > 0 && top ? Math.round((top.total / stats.total) * 100) : 0

  const cards = [
    {
      label: 'Total spent',
      value: formatCurrency(stats?.total ?? 0),
      hint: `${stats?.count ?? 0} transaction${(stats?.count ?? 0) === 1 ? '' : 's'}`,
      icon: Wallet,
      tint: 'bg-indigo-500/10 text-indigo-600',
    },
    {
      label: 'Average expense',
      value: formatCurrency(stats?.average ?? 0),
      hint: 'per transaction',
      icon: Receipt,
      tint: 'bg-emerald-500/10 text-emerald-600',
    },
    {
      label: 'Daily average',
      value: formatCurrency(stats?.perDay ?? 0),
      hint: stats?.granularity === 'month' ? 'across the selected range' : 'per day in range',
      icon: CalendarDays,
      tint: 'bg-amber-500/10 text-amber-600',
    },
    {
      label: 'Top category',
      value: top ? `${top.emoji} ${top.name}` : '—',
      hint: top ? `${formatCurrency(top.total)} · ${topShare}% of spend` : 'No spending yet',
      icon: TrendingUp,
      tint: 'bg-rose-500/10 text-rose-600',
      small: true,
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon
        return (
          <Card key={card.label} className="border-border/70 shadow-sm">
            <CardContent className="flex flex-col gap-2 p-3 sm:gap-3 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs">
                  {card.label}
                </span>
                <span className={cn('hidden h-8 w-8 place-items-center rounded-lg sm:grid', card.tint)}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              {loading ? (
                <SkeletonLine className="h-7 w-24" />
              ) : (
                <p
                  className={cn(
                    'font-semibold tracking-tight tabular-nums text-foreground',
                    card.small ? 'truncate text-base sm:text-lg' : 'text-xl sm:text-[1.75rem]',
                  )}
                  title={card.value}
                >
                  {card.value}
                </p>
              )}
              {loading ? (
                <SkeletonLine className="h-3 w-20" />
              ) : (
                <p className="text-xs text-muted-foreground">{card.hint}</p>
              )}
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
