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

export interface FocusMemory {
  element: HTMLElement
  /** The opener's slot in the tree, as indices into `parent.children`. */
  path: number[]
  /** Position among the document's focusable controls, the last resort. */
  index: number
}

function elementPath(element: HTMLElement): number[] {
  const path: number[] = []
  let node: HTMLElement | null = element
  while (node?.parentElement) {
    path.unshift(Array.prototype.indexOf.call(node.parentElement.children, node))
    node = node.parentElement
  }
  return path
}

function resolveByPath(path: number[]): HTMLElement | null {
  let node: Element | null = document.documentElement
  for (const index of path) {
    if (!node) return null
    node = node.children[index] ?? null
  }
  return node instanceof HTMLElement ? node : null
}

export function rememberFocus(): FocusMemory | null {
  const element = document.activeElement
  if (!(element instanceof HTMLElement)) return null
  return { element, path: elementPath(element), index: focusableWithin(document).indexOf(element) }
}

function childElements(node: HTMLElement): HTMLElement[] {
  return Array.from(node.children).filter((child): child is HTMLElement => child instanceof HTMLElement)
}

function firstFocusable(node: HTMLElement): HTMLElement | null {
  if (node.matches(FOCUSABLE_SELECTOR) && isVisible(node)) return node
  return focusableWithin(node)[0] ?? null
}

function lastFocusable(node: HTMLElement): HTMLElement | null {
  const items = focusableWithin(node)
  if (node.matches(FOCUSABLE_SELECTOR) && isVisible(node)) items.unshift(node)
  return items[items.length - 1] ?? null
}

function focusIfPossible(candidate: HTMLElement | null): boolean {
  if (!candidate) return false
  candidate.focus()
  return document.activeElement === candidate
}

/**
 * Put focus where the opener used to be, in the list as it is now: the row that
 * took its place if there is one, else the nearest control after the hole it
 * left, else the nearest one before it. The search never leaves the opener's own
 * container and its immediate siblings — climbing further is how focus used to
 * end up on the toolbar.
 */
function focusNearRememberedPosition(memory: FocusMemory): boolean {
  const last = memory.path.length - 1
  const slot = resolveByPath(memory.path)

  if (slot) {
    const offset = Math.min(memory.path[last] ?? 0, childElements(slot).length)
    const children = childElements(slot)
    for (let index = offset; index < children.length; index += 1) {
      if (focusIfPossible(firstFocusable(children[index]))) return true
    }
    for (let index = offset - 1; index >= 0; index -= 1) {
      if (focusIfPossible(lastFocusable(children[index]))) return true
    }
    if (slot !== memory.element && focusIfPossible(firstFocusable(slot))) return true
  }

  // The slot itself is gone (the list was replaced): use the level above it.
  const parent = resolveByPath(memory.path.slice(0, last))
  if (!parent) return false
  const offset = memory.path[last] ?? 0
  const siblings = childElements(parent)
  for (let index = offset; index < siblings.length; index += 1) {
    if (focusIfPossible(firstFocusable(siblings[index]))) return true
  }
  for (let index = Math.min(offset, siblings.length) - 1; index >= 0; index -= 1) {
    if (focusIfPossible(lastFocusable(siblings[index]))) return true
  }
  return false
}

/** Last resort: the same position among the document's focusable controls. */
function focusByIndex(memory: FocusMemory, panel: HTMLElement | null) {
  const survivors = focusableWithin(document).filter((candidate) => !panel?.contains(candidate))
  if (survivors.length === 0) return
  const start = Math.max(0, Math.min(memory.index, survivors.length - 1))
  for (let offset = 0; offset < survivors.length; offset += 1) {
    if (focusIfPossible(survivors[(start + offset) % survivors.length])) return
  }
}

/** How long the watcher below may live before it gives up and stops itself. */
export const WATCH_BOUND_MS = 5000

/**
 * Confirming a delete removes the row whose button opened the dialog — but the
 * row is re-fetched, so the list is emptied and refilled a tick (or a request)
 * after the dialog closed. Focus is still on the opener at that moment, so watch
 * for the opener leaving the document, then keep looking for a control near
 * where it was until the list is back — deciding while the list is momentarily
 * empty is what used to throw focus at the toolbar.
 *
 * Returns the stop function; every path out of here disconnects the observer,
 * including the bound firing while the opener is still on the page (a plain
 * Cancel), so nothing is left running behind a closed dialog.
 */
export function watchOpenerRemoval(
  memory: FocusMemory,
  panel: HTMLElement | null,
  boundMs: number = WATCH_BOUND_MS,
): () => void {
  const opener = memory.element
  const { body } = document
  let stopped = false
  let bound: ReturnType<typeof setTimeout> | undefined

  const stop = () => {
    if (stopped) return
    stopped = true
    observer.disconnect()
    if (bound) clearTimeout(bound)
  }

  const attempt = (final = false) => {
    if (stopped) return
    const active = document.activeElement
    if (opener.isConnected) {
      if (final) {
        stop()
        return
      }
      // Someone moved focus on to another control: nothing left to protect.
      if (active && active !== body && active !== opener) stop()
      return
    }
    if (active && active !== body && active.isConnected) {
      stop()
      return
    }
    if (focusNearRememberedPosition(memory)) {
      stop()
      return
    }
    if (final) {
      stop()
      focusByIndex(memory, panel)
    }
  }

  const observer = new MutationObserver(() => attempt())
  observer.observe(body, { childList: true, subtree: true })
  bound = setTimeout(() => attempt(true), boundMs)
  requestAnimationFrame(() => attempt())
  return stop
}

/**
 * Return focus to the opener. When the opener is already gone, put focus where
 * it was rather than dumping it on `<body>`. Returns the stop function of the
 * watcher it leaves behind, if any.
 */
function restoreFocus(memory: FocusMemory | null, panel: HTMLElement | null): (() => void) | null {
  if (!memory) return null
  const { element } = memory
  if (element.isConnected) {
    element.focus()
    if (document.activeElement === element) return watchOpenerRemoval(memory, panel)
    focusByIndex(memory, panel)
    return null
  }
  return watchOpenerRemoval(memory, panel)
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
  const stopWatcherRef = useRef<(() => void) | null>(null)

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

    // A dialog that reopens cancels the watcher its last close left behind.
    stopWatcherRef.current?.()
    stopWatcherRef.current = null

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
      stopWatcherRef.current?.()
      stopWatcherRef.current = restoreFocus(opener, panel)
    }
  }, [open, panelRef])

  // Nothing may outlive the dialog's own component.
  useEffect(
    () => () => {
      stopWatcherRef.current?.()
      stopWatcherRef.current = null
    },
    [],
  )
}
