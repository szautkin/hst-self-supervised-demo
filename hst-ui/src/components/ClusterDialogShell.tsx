import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  title: string;
  description: string;
  disabled?: boolean;
  /** Show skeleton grid instead of children. */
  loading?: boolean;
  softLoading?: boolean;
  canApply: boolean;
  skeletonCount?: number;
  footerStart?: ReactNode;
  children: ReactNode;
  onApply: () => void;
  onOpenChange: (open: boolean) => void;
};

export function ClusterDialogShell({
  open,
  title,
  description,
  disabled,
  loading,
  softLoading,
  canApply,
  skeletonCount = 30,
  footerStart,
  children,
  onApply,
  onOpenChange,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showClose
        className={cn(
          "flex flex-col gap-0 overflow-hidden bg-card p-0 panel-safe rounded-xl",
          "left-2 right-2 top-2 bottom-2 h-auto max-h-[calc(100dvh-1rem)] w-auto max-w-none translate-x-0 translate-y-0",
          "md:left-1/2 md:right-auto md:top-1/2 md:bottom-auto md:h-[80vh] md:max-h-[80vh] md:w-[80vw] md:-translate-x-1/2 md:-translate-y-1/2"
        )}
      >
        <DialogHeader className="shrink-0 border-b px-4 py-3 pr-12">
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription>{description}</DialogDescription>
            </div>
            {softLoading ? (
              <Loader2 className="mt-1 size-4 animate-spin text-muted-foreground" />
            ) : null}
          </div>
        </DialogHeader>

        <div
          className={
            softLoading
              ? "min-h-0 flex-1 overflow-y-auto opacity-50 pointer-events-none"
              : "min-h-0 flex-1 overflow-y-auto"
          }
        >
          {loading ? (
            <div className="grid grid-cols-1 justify-items-center gap-4 p-3 md:grid-cols-[repeat(auto-fill,minmax(146px,146px))] md:justify-items-stretch md:justify-start md:gap-4">
              {Array.from({ length: skeletonCount }, (_, i) => (
                <Skeleton
                  key={i}
                  className="aspect-square w-full max-w-[364px] rounded-xl md:size-[146px] md:max-w-none md:rounded-md"
                />
              ))}
            </div>
          ) : (
            children
          )}
        </div>

        <DialogFooter className="shrink-0 flex-col gap-2 border-t px-4 py-3 sm:flex-col sm:space-x-0">
          {footerStart}
          <div className="flex w-full flex-wrap justify-stretch gap-2 sm:justify-end">
            <Button
              variant="outline"
              className="min-h-10 flex-1 sm:flex-none"
              onClick={() => onOpenChange(false)}
              disabled={disabled}
            >
              Close
            </Button>
            <Button
              className="min-h-10 flex-1 sm:flex-none"
              onClick={onApply}
              disabled={disabled || loading || softLoading || !canApply}
            >
              {loading || softLoading ? <Loader2 className="animate-spin" /> : null}
              Apply clusters
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
