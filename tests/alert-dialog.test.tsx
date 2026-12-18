import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test'
import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { useState, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import {
  AlertDialog,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../src/components/ui/alert-dialog'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '../src/components/ui/dialog'
import { Button } from '../src/components/ui/button'
import { rememberFocus, watchOpenerRemoval } from '../src/components/ui/modal-behavior'

/**
 * Behaviour tests for the modal primitives. They render into a real DOM so the
 * things QA measured — scroll lock, Escape, focus return, the accessible name —
 * are asserted on the actual open/close cycle instead of on static markup.
 */

/** Counts the observers the focus watcher opens, so a leaked one is visible. */
const trackedObservers: { live: boolean }[] = []

function liveObservers() {
  return trackedObservers.filter((observer) => observer.live).length
}

beforeAll(() => {
  GlobalRegistrator.register()
  const Base = globalThis.MutationObserver
  class TrackedObserver extends Base {
    live = true
    constructor(callback: MutationCallback) {
      super(callback)
      trackedObservers.push(this)
    }
    override disconnect() {
      this.live = false
      super.disconnect()
    }
  }
  ;(globalThis as any).MutationObserver = TrackedObserver
})

afterAll(() => {
  GlobalRegistrator.unregister()
})

let container: HTMLDivElement | null = null
let root: Root | null = null

/** Let React flush the state update a DOM interaction queued. */
function tick() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

/** React schedules commits on its own task queue, so poll instead of guessing a delay. */
async function waitFor(predicate: () => boolean, label: string) {
  const deadline = Date.now() + 2000
  while (Date.now() < deadline) {
    if (predicate()) return
    await tick()
  }
  throw new Error(`timed out waiting for ${label}`)
}

async function mount(element: ReactElement) {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  root.render(element)
  await tick()
}

afterEach(async () => {
  trackedObservers.length = 0
  if (root) root.unmount()
  await tick()
  container?.remove()
  root = null
  container = null
  document.body.style.overflow = ''
  document.documentElement.style.overflow = ''
  document.body.style.paddingRight = ''
})

function buttonByText(text: string, scope: ParentNode = document) {
  const match = Array.from(scope.querySelectorAll('button')).find((button) => button.textContent?.trim() === text)
  if (!match) throw new Error(`no button with text "${text}"`)
  return match
}

async function click(element: HTMLElement) {
  element.click()
  await tick()
  await tick()
}

async function pressEscape() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
  await tick()
  await tick()
}

async function pressTab(shiftKey = false) {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true }))
  await tick()
  await tick()
}

/** Mirrors the delete confirmation in App.tsx: confirming removes the row that opened it. */
function DeleteConfirmation() {
  const [rows, setRows] = useState(['Coffee', 'Bus fare'])
  const [deleting, setDeleting] = useState<string | null>(null)
  const [confirmed, setConfirmed] = useState<string[]>([])

  return (
    <div>
      <ul data-testid="rows">
        {rows.map((row) => (
          <li key={row}>
            <span>{row}</span>{' '}
            <button type="button" aria-label={`Delete ${row}`} onClick={() => setDeleting(row)}>
              trash
            </button>
          </li>
        ))}
      </ul>
      <button type="button">Add expense</button>
      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
          <AlertDialogDescription>
            {deleting ? `"${deleting}" will be removed permanently. This cannot be undone.` : ''}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              setConfirmed((done) => [...done, deleting as string])
              setRows((current) => current.filter((row) => row !== deleting))
              setDeleting(null)
            }}
          >
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialog>
      <output data-testid="confirmed">{confirmed.join(',')}</output>
    </div>
  )
}

/**
 * Mirrors the real delete flow: confirming closes the dialog, the list then
 * re-fetches (so the rows disappear for a beat) and comes back with the row
 * gone — the opener is already detached by the time focus would return to it.
 */
function AsyncDeleteConfirmation() {
  const [rows, setRows] = useState(['Coffee', 'Bus fare'])
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState<string | null>(null)

  return (
    <div>
      <button type="button">Add expense</button>
      <div data-testid="list-region">
        {loading ? (
          <p>Loading expenses…</p>
        ) : (
          <ul data-testid="rows">
            {rows.map((row) => (
              <li key={row}>
                <span>{row}</span>{' '}
                <button type="button" aria-label={`Delete ${row}`} onClick={() => setDeleting(row)}>
                  trash
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
          <AlertDialogDescription>{`"${deleting}" will be removed permanently.`}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => setDeleting(null)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={() => {
              const row = deleting
              setDeleting(null)
              setLoading(true)
              setTimeout(() => {
                setRows((current) => current.filter((item) => item !== row))
                setLoading(false)
              }, 19)
            }}
          >
            Delete
          </Button>
        </AlertDialogFooter>
      </AlertDialog>
    </div>
  )
}

async function openDeleteConfirmation(row = 'Coffee') {
  await mount(<DeleteConfirmation />)
  const trash = document.querySelector<HTMLButtonElement>(`button[aria-label="Delete ${row}"]`)!
  trash.focus()
  await click(trash)
  await waitFor(() => panel() !== null, 'the delete confirmation to open')
  await tick()
  return trash
}

function panel() {
  return document.querySelector<HTMLElement>('[role="alertdialog"]')
}

describe('alert dialog modal behaviour', () => {
  test('locks background scroll while open and restores it exactly on close', async () => {
    const before = {
      html: document.documentElement.style.overflow,
      body: document.body.style.overflow,
      padding: document.body.style.paddingRight,
    }

    await openDeleteConfirmation()
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(document.body.style.overflow).toBe('hidden')

    await pressEscape()
    await waitFor(() => panel() === null, 'the delete confirmation to close')
    expect(panel()).toBeNull()
    expect(document.documentElement.style.overflow).toBe(before.html)
    expect(document.body.style.overflow).toBe(before.body)
    expect(document.body.style.paddingRight).toBe(before.padding)
  })

  test('Escape cancels: the dialog closes and nothing is deleted', async () => {
    await openDeleteConfirmation()
    await pressEscape()

    expect(panel()).toBeNull()
    expect(document.querySelector('[data-testid="confirmed"]')?.textContent).toBe('')
    expect(document.querySelectorAll('[data-testid="rows"] li')).toHaveLength(2)
  })

  test('Cancel returns focus to the trash button of the row that opened it', async () => {
    const trash = await openDeleteConfirmation()
    expect(document.activeElement).toBe(buttonByText('Cancel'))

    await click(buttonByText('Cancel'))
    await waitFor(() => panel() === null, 'the delete confirmation to close')

    expect(panel()).toBeNull()
    expect(document.activeElement).toBe(trash)
  })

  test('confirming returns focus to a control, not to <body>, even though the row is gone', async () => {
    await openDeleteConfirmation()
    await click(buttonByText('Delete'))
    await waitFor(() => panel() === null, 'the delete confirmation to close')

    expect(document.querySelector('[data-testid="confirmed"]')?.textContent).toBe('Coffee')
    expect(document.querySelectorAll('[data-testid="rows"] li')).toHaveLength(1)
    await waitFor(() => document.activeElement !== document.body, 'focus to be moved off <body>')
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.tagName).toBe('BUTTON')
    // the control next to where the row was, not a toolbar control far above it
    expect(document.querySelector('[data-testid="rows"]')?.contains(document.activeElement)).toBe(true)
  })

  test('focus does not fall to <body> when the row is removed after the dialog closed', async () => {
    await mount(<AsyncDeleteConfirmation />)
    const trash = document.querySelector<HTMLButtonElement>('button[aria-label="Delete Coffee"]')!
    trash.focus()
    await click(trash)
    await waitFor(() => panel() !== null, 'the delete confirmation to open')

    await click(buttonByText('Delete'))
    await waitFor(() => panel() === null, 'the delete confirmation to close')

    // the re-fetch: rows vanish for a beat, then come back without the row
    await waitFor(() => document.querySelectorAll('[data-testid="rows"] li').length === 1, 'the list to refill')
    await waitFor(() => document.activeElement !== document.body, 'focus to be moved off <body>')

    expect(document.querySelectorAll('[data-testid="rows"] li')).toHaveLength(1)
    expect(trash.isConnected).toBe(false)
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.tagName).toBe('BUTTON')
    expect(document.querySelector('[data-testid="rows"]')?.contains(document.activeElement)).toBe(true)
  })

  test('Cancel is the default focus, never the destructive confirm', async () => {
    await openDeleteConfirmation()

    expect(document.activeElement).toBe(buttonByText('Cancel'))
    expect(document.activeElement).not.toBe(buttonByText('Delete'))
  })

  test('Tab and Shift+Tab stay inside the dialog', async () => {
    await openDeleteConfirmation()
    const cancel = buttonByText('Cancel')
    const confirm = buttonByText('Delete')

    confirm.focus()
    await pressTab()
    expect(document.activeElement).toBe(cancel)

    await pressTab(true)
    expect(document.activeElement).toBe(confirm)
  })

  test('is a named modal: role, aria-modal, aria-labelledby and aria-describedby all resolve', async () => {
    await openDeleteConfirmation()
    const dialog = panel()!

    expect(dialog.getAttribute('role')).toBe('alertdialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')

    const titleId = dialog.getAttribute('aria-labelledby')!
    const descriptionId = dialog.getAttribute('aria-describedby')!
    expect(titleId).toBeTruthy()
    expect(descriptionId).toBeTruthy()
    expect(document.getElementById(titleId)?.textContent?.trim()).toBe('Delete this expense?')
    expect(document.getElementById(descriptionId)?.textContent?.trim()).toBe(
      '"Coffee" will be removed permanently. This cannot be undone.',
    )
  })

  test('the destructive confirm is distinguishable and every action is a 44px target', async () => {
    await openDeleteConfirmation()
    const dialog = panel()!

    expect(buttonByText('Delete').getAttribute('data-variant')).toBe('destructive')
    expect(buttonByText('Cancel').getAttribute('data-variant')).toBe('outline')
    expect(dialog.lastElementChild?.className).toContain('[&_button]:min-h-11')
  })
})

describe('the focus watcher never outlives the dialog', () => {
  test('stops itself when the opener stays on the page (a plain Cancel)', async () => {
    const button = document.createElement('button')
    button.textContent = 'opener'
    document.body.appendChild(button)
    button.focus()

    const memory = rememberFocus()!
    const stop = watchOpenerRemoval(memory, null, 60)
    expect(liveObservers()).toBe(1)

    await new Promise((resolve) => setTimeout(resolve, 250))

    expect(liveObservers()).toBe(0)
    stop()
    button.remove()
  })

  test('a reopen cancels the watcher the previous close left behind', async () => {
    await openDeleteConfirmation()
    await pressEscape()
    await waitFor(() => panel() === null, 'the delete confirmation to close')
    expect(liveObservers()).toBe(1)

    await click(document.querySelector<HTMLButtonElement>('button[aria-label="Delete Bus fare"]')!)
    await waitFor(() => panel() !== null, 'the delete confirmation to reopen')

    expect(liveObservers()).toBe(0)
  })

  test('unmounting the dialog stops its watcher', async () => {
    await openDeleteConfirmation()
    await pressEscape()
    await waitFor(() => panel() === null, 'the delete confirmation to close')
    expect(liveObservers()).toBe(1)

    root?.unmount()
    await tick()
    root = null
    container?.remove()
    container = null

    expect(liveObservers()).toBe(0)
  })
})

describe('dialog primitive shares the same modal behaviour', () => {
  test('Escape closes and focus returns to the trigger, with the page scrollable again', async () => {
    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger>Add expense</DialogTrigger>
          <DialogContent>
            <DialogTitle>Add expense</DialogTitle>
            <DialogDescription>Record a purchase.</DialogDescription>
            <Button onClick={() => setOpen(false)}>Cancel</Button>
          </DialogContent>
        </Dialog>
      )
    }

    await mount(<Harness />)
    const trigger = buttonByText('Add expense')
    trigger.focus()
    await click(trigger)
    await waitFor(() => document.querySelector('[role="dialog"]') !== null, 'the dialog to open')

    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    expect(document.documentElement.style.overflow).toBe('hidden')

    await pressEscape()
    await waitFor(() => document.querySelector('[role="dialog"]') === null, 'the dialog to close')

    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.documentElement.style.overflow).toBe('')
    expect(document.activeElement).toBe(trigger)
  })
})
