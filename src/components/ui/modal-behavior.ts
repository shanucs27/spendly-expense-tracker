import { useEffect, useRef } from 'react'

/**
 * Modal behaviour shared by every modal primitive (`dialog.tsx`, `alert-dialog.tsx`)
 * so the two cannot drift apart again:
 *
 * - `html` + `body` scroll lock, restored exactly on close and on unmount
 * - Escape closes (i.e. cancels) — never confirms
 * - Tab / Shift+Tab trapped inside the panel
 * - focus moved into the panel on open and returned to the element that opened it
 */

export const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** The control that destroys data; it must never be the default focus of a modal. */
export const DESTRUCTIVE_SELECTOR = '[data-variant="destructive"], [data-destructive]'

function isVisible(element: HTMLElement) {
  return element.getClientRects().length > 0
}

function focusableWithin(root: ParentNode): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(isVisible)
}

/** `[data-autofocus]`, else the first focusable control that is not destructive. */
export function initialFocusTarget(panel: HTMLElement): HTMLElement | undefined {
  const explicit = panel.querySelector<HTMLElement>('[data-autofocus]')
  if (explicit) return explicit
  const focusable = focusableWithin(panel)
  return focusable.find((element) => !element.matches(DESTRUCTIVE_SELECTOR)) ?? focusable[0]
}

interface FocusMemory {
  element: HTMLElement
  /** Position among the document's focusable controls, used when `element` is gone. */
  index: number
}

function rememberFocus(): FocusMemory | null {
  const element = document.activeElement
  if (!(element instanceof HTMLElement)) return null
  return { element, index: focusableWithin(document).indexOf(element) }
}

/**
 * Return focus to the opener. When the opener no longer exists — confirming a
 * delete removes the row whose button opened the dialog — fall back to the
 * nearest surviving control in document order instead of dumping focus on
 * `<body>`.
 */
function restoreFocus(memory: FocusMemory | null, panel: HTMLElement | null) {
  if (!memory) return
  const { element, index } = memory
  if (element.isConnected) {
    element.focus()
    if (document.activeElement === element) return
  }
  const survivors = focusableWithin(document).filter((candidate) => !panel?.contains(candidate))
  if (survivors.length === 0) return
  const start = Math.max(0, Math.min(index, survivors.length - 1))
  for (let offset = 0; offset < survivors.length; offset += 1) {
    const candidate = survivors[(start + offset) % survivors.length]
    candidate.focus()
    if (document.activeElement === candidate) return
  }
}

export interface ModalBehaviorOptions {
  open: boolean
  /** The panel that holds the dialog's content; focus is trapped inside it. */
  panelRef: { readonly current: HTMLElement | null }
  /** Called for Escape and for nothing else: closing a modal is always a cancel. */
  onClose: () => void
}

export function useModalBehavior({ open, panelRef, onClose }: ModalBehaviorOptions) {
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  const openerRef = useRef<{ memory: FocusMemory | null } | null>(null)
  const wasOpenRef = useRef(false)

  // Captured during render, before the panel mounts and takes focus, so focus
  // returns to the element that opened the dialog rather than to <body>.
  // Keyed on the closed→open transition, so re-renders (and StrictMode's
  // double-invoked effects) keep the opener instead of overwriting it.
  if (open && !wasOpenRef.current && typeof document !== 'undefined') {
    openerRef.current = { memory: rememberFocus() }
  }
  wasOpenRef.current = open

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return

    const opener = openerRef.current?.memory ?? null
    const { body, documentElement } = document
    const previousOverflow = body.style.overflow
    const previousHtmlOverflow = documentElement.style.overflow
    const previousPaddingRight = body.style.paddingRight
    const scrollbarWidth = window.innerWidth - documentElement.clientWidth
    body.style.overflow = 'hidden'
    documentElement.style.overflow = 'hidden'
    if (scrollbarWidth > 0) body.style.paddingRight = `${scrollbarWidth}px`

    initialFocusTarget(panel)?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const items = focusableWithin(panel)
      if (items.length === 0) {
        event.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const inside = active instanceof Node && panel.contains(active)
      if (event.shiftKey) {
        if (!inside || active === first) {
          event.preventDefault()
          last.focus()
        }
        return
      }
      if (!inside || active === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      body.style.overflow = previousOverflow
      documentElement.style.overflow = previousHtmlOverflow
      body.style.paddingRight = previousPaddingRight
      restoreFocus(opener, panel)
    }
  }, [open, panelRef])
}
