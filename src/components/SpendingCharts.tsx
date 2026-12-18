import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatCompactCurrency, formatCurrency, formatPeriodLabel, type Stats } from '@/lib/tracker'

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-popover-foreground">{label}</p>
      <p className="tabular-nums text-muted-foreground">{formatCurrency(Number(payload[0].value))}</p>
    </div>
  )
}

export function SpendingCharts({ stats, loading }: { stats: Stats | null; loading: boolean }) {
  const granularity = stats?.granularity ?? 'day'
  const trend = (stats?.byPeriod ?? []).map((point) => ({
    label: formatPeriodLabel(point.key, granularity),
    total: point.total,
  }))
  const categories = stats?.byCategory ?? []
  const total = stats?.total ?? 0
  const tickInterval = Math.max(0, Math.ceil(trend.length / 7) - 1)

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-5">
      <Card className="border-border/70 shadow-sm lg:col-span-3">
        <CardHeader className="flex flex-row items-baseline justify-between gap-2 px-4 pb-0 pt-4 sm:px-5 sm:pt-5">
          <CardTitle className="text-base">Spending over time</CardTitle>
          <span className="text-xs text-muted-foreground">
            {granularity === 'day' ? 'Daily' : 'Monthly'} totals
          </span>
        </CardHeader>
        <CardContent className="px-2 pb-3 pt-4 sm:px-3">
          {loading ? (
            <div className="h-[230px] animate-pulse rounded-lg bg-muted/60 sm:h-[280px]" />
          ) : trend.length === 0 || total === 0 ? (
            <div className="grid h-[230px] place-items-center text-sm text-muted-foreground sm:h-[280px]">
              No spending in this range yet.
            </div>
          ) : (
            <div className="h-[230px] w-full sm:h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="barFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#8b5cf6" stopOpacity={0.55} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    interval={tickInterval}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    tickMargin={8}
                  />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    tickFormatter={(value: number) => formatCompactCurrency(value)}
                  />
                  <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(99,102,241,0.06)' }} />
                  <Bar dataKey="total" fill="url(#barFill)" radius={[6, 6, 0, 0]} maxBarSize={44} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border-border/70 shadow-sm lg:col-span-2">
        <CardHeader className="px-4 pb-0 pt-4 sm:px-5 sm:pt-5">
          <CardTitle className="text-base">By category</CardTitle>
        </CardHeader>
        <CardContent className="px-4 pb-4 pt-2 sm:px-5">
          {loading ? (
            <div className="h-[230px] animate-pulse rounded-lg bg-muted/60" />
          ) : categories.length === 0 ? (
            <div className="grid h-[230px] place-items-center text-sm text-muted-foreground">
              Add an expense to see the breakdown.
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="relative mx-auto h-[180px] w-full max-w-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categories}
                      dataKey="total"
                      nameKey="name"
                      innerRadius="62%"
                      outerRadius="92%"
                      paddingAngle={2}
                      strokeWidth={0}
                      isAnimationActive={false}
                    >
                      {categories.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<ChartTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center">
                  <div className="text-center">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Total</p>
                    <p className="text-lg font-semibold tabular-nums">{formatCompactCurrency(total)}</p>
                  </div>
                </div>
              </div>
              <ul className="flex flex-col gap-1.5">
                {categories.slice(0, 5).map((category) => {
                  const share = total > 0 ? Math.round((category.total / total) * 100) : 0
                  return (
                    <li key={category.id} className="flex items-center gap-2 text-sm">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: category.color }}
                      />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">
                        {category.emoji} {category.name}
                      </span>
                      <span className="tabular-nums text-muted-foreground">{share}%</span>
                      <span className="w-20 text-right font-medium tabular-nums">
                        {formatCurrency(category.total)}
                      </span>
                    </li>
                  )
                })}
                {categories.length > 5 && (
                  <li className="pt-1 text-xs text-muted-foreground">
                    +{categories.length - 5} more categories
                  </li>
                )}
              </ul>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
