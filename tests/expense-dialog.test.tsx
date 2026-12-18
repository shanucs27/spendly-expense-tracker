import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ExpenseDialog } from '../src/components/ExpenseDialog'
import type { Category } from '../src/lib/tracker'

const categories: Category[] = [
  { id: 'c1', name: 'Groceries', color: '#22c55e', emoji: '🛒', sortOrder: 0 },
  { id: 'c2', name: 'Transport', color: '#3b82f6', emoji: '🚗', sortOrder: 1 },
]

const noop = () => {}

function render() {
  return renderToStaticMarkup(
    <ExpenseDialog open onOpenChange={noop} categories={categories} expense={null} onSaved={noop} />,
  )
}

function attribute(html: string, name: string) {
  return html.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? null
}

describe('add expense dialog on a short mobile viewport', () => {
  test('the panel is capped with dvh so it shrinks with mobile browser chrome', () => {
    const html = render()
    expect(html).toContain('max-h-[calc(100dvh-1.5rem)]')
    expect(html).not.toContain('92vh')
  })

  test('only the field list scrolls and the footer sits outside it, so submit is always reachable', () => {
    const html = render()
    expect(html).toContain('id="expense-form"')

    const form = html.slice(html.indexOf('<form'), html.indexOf('</form>'))
    expect(form).toContain('overflow-y-auto')
    expect(form).toContain('min-h-0')

    const footer = html.slice(html.indexOf('</form>'))
    expect(footer).toContain('type="submit"')
    expect(footer).toContain('form="expense-form"')
    expect(footer).not.toContain('overflow-y-auto')
  })

  test('cancel and submit are at least 44px tall', () => {
    const html = render()
    const buttons = html.slice(html.indexOf('</form>')).match(/<button[^>]*>/g) ?? []
    const actionButtons = buttons.filter((tag) => tag.includes('h-11 flex-1'))
    expect(actionButtons.length).toBe(2)
  })

  test('the panel is a labelled modal dialog', () => {
    const html = render()
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')

    const labelledBy = attribute(html, 'aria-labelledby')
    expect(labelledBy).toBeTruthy()
    expect(html).toContain(`id="${labelledBy}"`)
    expect(html).toContain('<h2 id="' + labelledBy + '"')
    expect(html).toContain('Add expense</h2>')
  })

  test('the amount field asks for the numeric keypad and takes initial focus', () => {
    const html = render()
    const amount = html.slice(html.indexOf('id="amount"'), html.indexOf('id="amount"') + 300)
    expect(amount).toMatch(/inputmode="decimal"/i)
    expect(amount).toContain('data-autofocus')
  })
})
