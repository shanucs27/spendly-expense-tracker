import { Pencil, Receipt, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { categoryColor, categoryTint } from '@/lib/category-color'
import { formatCurrency, formatDate, type Expense } from '@/lib/tracker'

interface ExpenseListProps {
  expenses: Expense[]
  loading: boolean
  totalCount: number
  onEdit: (expense: Expense) => void
  onDelete: (expense: Expense) => void
  onAdd: () => void
  onLoadSample: () => void
}

export function ExpenseList({
  expenses,
  loading,
  totalCount,
  onEdit,
  onDelete,
  onAdd,
  onLoadSample,
}: ExpenseListProps) {
  const shownTotal = expenses.reduce((sum, expense) => sum + expense.amount, 0)

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader className="flex flex-row flex-wrap items-baseline justify-between gap-2 px-4 pb-2 pt-4 sm:px-5 sm:pt-5">
        <CardTitle className="text-base">Transactions</CardTitle>
        <span className="text-xs text-muted-foreground">
          {expenses.length} shown · {formatCurrency(shownTotal)}
        </span>
      </CardHeader>
      <CardContent className="p-0">
        {loading ? (
          <div className="flex flex-col gap-2 p-4">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="h-14 animate-pulse rounded-lg bg-muted/60" />
            ))}
          </div>
        ) : expenses.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-14 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-muted">
              <Receipt className="h-6 w-6 text-muted-foreground" />
            </span>
            <div>
              <p className="font-medium">
                {totalCount === 0 ? 'No expenses yet' : 'Nothing matches these filters'}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {totalCount === 0
                  ? 'Add your first expense or load sample data to explore the dashboard.'
                  : 'Try a different search, category or date range.'}
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={onAdd}>
                Add expense
              </Button>
              {totalCount === 0 && (
                <Button size="sm" variant="outline" onClick={onLoadSample}>
                  Load sample data
                </Button>
              )}
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {expenses.map((expense) => {
              const category = expense.category
              const color = categoryColor(category?.color)
              return (
                <li
                  key={expense.id}
                  className="flex items-center gap-3 px-3 py-3 transition-colors hover:bg-muted/40 sm:px-5"
                >
                  <span
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm"
                    style={{ backgroundColor: categoryTint(color) }}
                    aria-hidden
                  >
                    {category?.emoji ?? '💸'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{expense.description}</p>
                    <span
                      className="mt-1 inline-flex max-w-full min-w-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
                      style={{ backgroundColor: categoryTint(color), color }}
                    >
                      <span className="shrink-0" aria-hidden>
                        {category?.emoji ?? '💸'}
                      </span>
                      <span className="min-w-0 truncate">{category?.name ?? 'Uncategorized'}</span>
                    </span>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatDate(expense.date)}
                      {expense.note ? ` · ${expense.note}` : ''}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold tabular-nums">
                    {formatCurrency(expense.amount)}
                  </p>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground"
                      aria-label={`Edit ${expense.description}`}
                      onClick={() => onEdit(expense)}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      aria-label={`Delete ${expense.description}`}
                      onClick={() => onDelete(expense)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
