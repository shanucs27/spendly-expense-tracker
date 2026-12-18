import { CalendarDays, Receipt, TrendingUp, Wallet } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/cn'
import { formatCurrency, type Stats } from '@/lib/tracker'

interface StatsCardsProps {
  stats: Stats | null
  loading: boolean
}

function SkeletonLine({ className }: { className?: string }) {
  return <div aria-hidden className={cn('animate-pulse rounded bg-muted', className)} />
}

function spokenCurrency(value: number) {
  const abs = Math.abs(value)
  let dollars = Math.floor(abs)
  let cents = Math.round((abs - dollars) * 100)
  if (cents === 100) {
    dollars += 1
    cents = 0
  }
  const amount = dollars.toLocaleString('en-US')
  const sign = value < 0 ? 'minus ' : ''
  return cents === 0 ? `${sign}${amount} dollars` : `${sign}${amount} dollars and ${cents} cents`
}

function transactions(count: number) {
  return `${count} transaction${count === 1 ? '' : 's'}`
}

export function StatsCards({ stats, loading }: StatsCardsProps) {
  const top = stats?.byCategory[0]
  const topShare = stats && stats.total > 0 && top ? Math.round((top.total / stats.total) * 100) : 0
  const count = stats?.count ?? 0

  const cards = [
    {
      id: 'stat-total-spent',
      label: 'Total spent',
      value: formatCurrency(stats?.total ?? 0),
      hint: transactions(count),
      spoken: `Total spent: ${spokenCurrency(stats?.total ?? 0)}. ${transactions(count)}.`,
      icon: Wallet,
      tint: 'bg-indigo-500/10 text-indigo-600',
    },
    {
      id: 'stat-average-expense',
      label: 'Average expense',
      value: formatCurrency(stats?.average ?? 0),
      hint: 'per transaction',
      spoken: `Average expense: ${spokenCurrency(stats?.average ?? 0)} per transaction.`,
      icon: Receipt,
      tint: 'bg-emerald-500/10 text-emerald-600',
    },
    {
      id: 'stat-daily-average',
      label: 'Daily average',
      value: formatCurrency(stats?.perDay ?? 0),
      hint: stats?.granularity === 'month' ? 'across the selected range' : 'per day in range',
      spoken: `Daily average: ${spokenCurrency(stats?.perDay ?? 0)} ${
        stats?.granularity === 'month' ? 'across the selected range' : 'per day in range'
      }.`,
      icon: CalendarDays,
      tint: 'bg-amber-500/10 text-amber-600',
    },
    {
      id: 'stat-top-category',
      label: 'Top category',
      value: top ? `${top.emoji} ${top.name}` : '—',
      hint: top ? `${formatCurrency(top.total)} · ${topShare}% of spend` : 'No spending yet',
      spoken: top
        ? `Top category: ${top.name}, ${spokenCurrency(top.total)}, ${topShare} percent of spend.`
        : 'Top category: none yet. No spending yet.',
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
          <Card key={card.id} className="border-border/70 shadow-sm">
            <section
              aria-labelledby={card.id}
              aria-busy={loading || undefined}
              className="flex flex-col gap-2 p-3 sm:gap-3 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id={card.id}
                  className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground sm:text-xs"
                >
                  {card.label}
                </h2>
                <span aria-hidden className={cn('hidden h-8 w-8 place-items-center rounded-lg sm:grid', card.tint)}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              {loading ? (
                <>
                  <SkeletonLine className="h-7 w-24" />
                  <SkeletonLine className="h-3 w-20" />
                  <span className="sr-only">Loading</span>
                </>
              ) : (
                <>
                  <p
                    aria-hidden
                    className={cn(
                      'font-semibold tracking-tight tabular-nums text-foreground',
                      card.small ? 'truncate text-base sm:text-lg' : 'text-xl sm:text-[1.75rem]',
                    )}
                    title={card.value}
                  >
                    {card.value}
                  </p>
                  <p aria-hidden className="text-xs text-muted-foreground">
                    {card.hint}
                  </p>
                  <span className="sr-only">{card.spoken}</span>
                </>
              )}
            </section>
          </Card>
        )
      })}
    </div>
  )
}
