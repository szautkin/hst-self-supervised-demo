import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** Shared chrome size for observation image + detail modals. */
export const OBSERVATION_MODAL_CONTENT_CLASS =
  "flex max-h-[min(100dvh,92vh)] w-[min(100vw-1.5rem,80vw)] max-w-[80vw] flex-col gap-3 overflow-hidden md:h-[min(100dvh,90vh)] md:max-h-[min(100dvh,90vh)]";

/**
 * Image stage sizing: capped height when stacked (mobile),
 * fills the left column on desktop split.
 */
export const OBSERVATION_IMAGE_STAGE_CLASS =
  "min-h-[220px] h-[min(42dvh,320px)] md:h-full md:min-h-0";

/** Muted frame around ObservationImageViewer (shared by image + detail modals). */
export function ObservationImagePanel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl bg-muted p-1.5",
        className
      )}
    >
      {children}
    </div>
  );
}

export function ObservationIdFields({
  observationId,
  productId,
  publisherId,
}: {
  observationId: string;
  productId: string;
  publisherId: string;
}) {
  return (
    <dl className="grid gap-1 font-mono text-[12px] leading-snug sm:text-[13px]">
      <div className="grid gap-0.5 sm:grid-cols-[7.5rem_1fr] sm:gap-2">
        <dt className="font-semibold text-muted-foreground">observationID</dt>
        <dd className="break-all font-medium text-foreground">{observationId}</dd>
      </div>
      <div className="grid gap-0.5 sm:grid-cols-[7.5rem_1fr] sm:gap-2">
        <dt className="font-semibold text-muted-foreground">productID</dt>
        <dd className="break-all font-medium text-foreground">{productId}</dd>
      </div>
      <div className="grid gap-0.5 sm:grid-cols-[7.5rem_1fr] sm:gap-2">
        <dt className="font-semibold text-muted-foreground">publisherID</dt>
        <dd className="break-all font-medium text-foreground">{publisherId}</dd>
      </div>
    </dl>
  );
}

type Props = {
  title: string;
  onClose: () => void;
  image: ReactNode;
  body: ReactNode;
  actions?: ReactNode;
};

function StackedPanel({
  image,
  body,
  actions,
  className,
}: {
  image: ReactNode;
  body: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-0 flex-1 flex-col gap-3 overflow-hidden", className)}>
      <div className="shrink-0">{image}</div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">{body}</div>
      {actions ? <div className="shrink-0">{actions}</div> : null}
    </div>
  );
}

/**
 * Shared observation modal chrome:
 * mobile — image → scrollable body → actions
 * desktop — image | body+actions (tall, image column fills height)
 */
export function ObservationModalShell({
  title,
  onClose,
  image,
  body,
  actions,
}: Props) {
  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent
        className={OBSERVATION_MODAL_CONTENT_CLASS}
        aria-describedby={undefined}
      >
        <DialogHeader className="sr-only">
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>

        <StackedPanel
          className="md:hidden"
          image={image}
          body={body}
          actions={actions}
        />
        <div className="hidden min-h-0 flex-1 gap-4 overflow-hidden md:grid md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="flex min-h-0 flex-col">{image}</div>
          <div className="flex min-h-0 flex-col gap-3 overflow-hidden">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">{body}</div>
            {actions ? <div className="shrink-0">{actions}</div> : null}
          </div>
        </div>

        <DialogFooter className="shrink-0 justify-center md:justify-end">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
