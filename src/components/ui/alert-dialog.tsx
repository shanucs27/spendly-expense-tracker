import { createContext, useContext, useId, useRef, type HTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { useModalBehavior } from './modal-behavior'

const AlertDialogContext = createContext<{ titleId: string; descriptionId: string }>({
  titleId: '',
  descriptionId: '',
})

interface AlertDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  children?: ReactNode
  className?: string
}

export function AlertDialog({ open, onOpenChange, children, className }: AlertDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  useModalBehavior({ open, panelRef, onClose: () => onOpenChange(false) })

  if (!open) return null

  return (
    <AlertDialogContext.Provider value={{ titleId, descriptionId }}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="fixed inset-0 bg-black/50" onClick={() => onOpenChange(false)} aria-hidden="true" />
        <div
          ref={panelRef}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          className={cn(
            'relative z-50 grid w-full max-w-md gap-4 rounded-xl border bg-background p-6 shadow-xl',
            className,
          )}
        >
          {children}
        </div>
      </div>
    </AlertDialogContext.Provider>
  )
}

export function AlertDialogHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1.5', className)} {...props} />
}

export function AlertDialogTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  const { titleId } = useContext(AlertDialogContext)
  return <h2 id={titleId} className={cn('text-lg font-semibold tracking-tight', className)} {...props} />
}

export function AlertDialogDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  const { descriptionId } = useContext(AlertDialogContext)
  return <p id={descriptionId} className={cn('text-sm text-muted-foreground', className)} {...props} />
}

export function AlertDialogFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-col-reverse gap-2 sm:flex-row sm:justify-end [&_button]:min-h-11',
        className,
      )}
      {...props}
    />
  )
}
