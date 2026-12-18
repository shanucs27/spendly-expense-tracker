import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/cn'
import { api, todayIso, toDateInputValue, type Category, type Expense, type ExpenseInput } from '@/lib/tracker'

interface ExpenseDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
  expense: Expense | null
  onSaved: (expense: Expense, mode: 'created' | 'updated') => void
}

export function ExpenseDialog({ open, onOpenChange, categories, expense, onSaved }: ExpenseDialogProps) {
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [date, setDate] = useState(todayIso())
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setAmount(expense ? String(expense.amount) : '')
    setDescription(expense?.description ?? '')
    setCategoryId(expense?.categoryId ?? categories[0]?.id ?? '')
    setDate(expense ? toDateInputValue(expense.date) : todayIso())
    setNote(expense?.note ?? '')
    setError(null)
    setSaving(false)
  }, [open, expense, categories])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    const parsedAmount = Number.parseFloat(amount)
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Enter an amount greater than 0.')
      return
    }
    if (!description.trim()) {
      setError('Give the expense a description.')
      return
    }
    if (!categoryId) {
      setError('Pick a category.')
      return
    }

    const payload: ExpenseInput = {
      amount: parsedAmount,
      description: description.trim(),
      categoryId,
      date,
      note: note.trim() || null,
    }

    setSaving(true)
    setError(null)
    try {
      if (expense) {
        const { expense: updated } = await api<{ expense: Expense }>(`/expenses/${expense.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        onSaved(updated, 'updated')
      } else {
        const { expense: created } = await api<{ expense: Expense }>('/expenses', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        onSaved(created, 'created')
      }
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the expense.')
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto p-5 sm:p-6">
        <DialogHeader>
          <DialogTitle>{expense ? 'Edit expense' : 'Add expense'}</DialogTitle>
          <DialogDescription>
            {expense ? 'Update the details and save your changes.' : 'Log what you spent and where it went.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="amount">Amount</Label>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-lg text-muted-foreground">
                $
              </span>
              <Input
                id="amount"
                inputMode="decimal"
                type="number"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="h-12 pl-9 text-lg font-semibold tabular-nums"
                autoFocus
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="description">Description</Label>
            <Input
              id="description"
              placeholder="Coffee, groceries, rent…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={120}
            />
          </div>

          <div className="grid gap-2">
            <Label>Category</Label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {categories.map((category) => {
                const active = category.id === categoryId
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => setCategoryId(category.id)}
                    className={cn(
                      'flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-sm transition-colors',
                      active
                        ? 'border-primary bg-primary/5 font-medium text-foreground ring-1 ring-primary'
                        : 'border-input hover:bg-accent',
                    )}
                  >
                    <span
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs"
                      style={{ backgroundColor: `${category.color}1f` }}
                    >
                      {category.emoji}
                    </span>
                    <span className="truncate">{category.name}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="date">Date</Label>
            <Input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="note">Note (optional)</Label>
            <Textarea
              id="note"
              placeholder="Anything worth remembering"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
            />
          </div>

          {error && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <DialogFooter className="mt-1 flex-row justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {expense ? 'Save changes' : 'Add expense'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
