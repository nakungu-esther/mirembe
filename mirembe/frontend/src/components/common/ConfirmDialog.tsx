import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  /** Extra content, e.g. a reason field. */
  children?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'destructive' | 'accent';
  pending?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
}

/** Used before any important or irreversible action. Stays open while the action is pending. */
export function ConfirmDialog({
  open, onOpenChange, title, description, children, confirmLabel = 'Confirm', cancelLabel = 'Cancel', tone = 'default', pending, confirmDisabled, onConfirm,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <AlertDialogContent className="rounded-2xl sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg text-forest-900">{title}</AlertDialogTitle>
          {description && <AlertDialogDescription className="text-ink-muted">{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel disabled={pending} className="rounded-xl">{cancelLabel}</AlertDialogCancel>
          <Button variant={tone} onClick={onConfirm} disabled={pending || confirmDisabled}>
            {pending && <Loader2 className="animate-spin" />}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
