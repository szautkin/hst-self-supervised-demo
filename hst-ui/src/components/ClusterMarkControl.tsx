import type { ClusterSelection } from "@/clusterSelection";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  label: string | null | undefined;
  selection: ClusterSelection;
  onMark: (kind: "include" | "exclude") => void;
  /** Tighter padding for table cells. */
  compact?: boolean;
  className?: string;
};

export function ClusterMarkControl({
  label,
  selection,
  onMark,
  compact = false,
  className,
}: Props) {
  const display = label?.trim() ? label.trim() : "UNMAPPED";
  const canMark = Boolean(label?.trim());

  return (
    <div
      className={cn(
        "flex w-full flex-col items-center justify-center gap-1.5 text-center",
        className
      )}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <span
        className={cn(
          "w-full rounded-md px-2 font-mono font-bold tracking-wide",
          compact ? "py-1 text-sm" : "py-1.5 text-base"
        )}
        style={{
          color: "var(--cluster-ribbon-yellow-fg)",
          backgroundImage:
            "linear-gradient(to left, color-mix(in srgb, var(--cluster-ribbon-yellow) 72%, transparent), color-mix(in srgb, var(--cluster-ribbon-yellow) 18%, transparent))",
        }}
      >
        {display}
      </span>
      {canMark ? (
        <div className="flex items-center justify-center gap-1.5">
          <Button
            type="button"
            size="sm"
            aria-pressed={selection === "include"}
            aria-label={`Include cluster ${display}`}
            className={cn(
              "min-w-9 px-2 font-bold text-white hover:opacity-90",
              compact ? "h-7 text-[10px]" : "text-xs md:px-3",
              selection === "include" &&
                "ring-2 ring-ring ring-offset-1 ring-offset-background"
            )}
            style={{
              backgroundColor:
                "color-mix(in srgb, var(--accent) 38%, var(--primary) 62%)",
            }}
            onClick={(e) => {
              e.stopPropagation();
              onMark("include");
            }}
          >
            {compact ? (
              "In"
            ) : (
              <>
                <span className="md:hidden">In</span>
                <span className="hidden md:inline">INCLUDE</span>
              </>
            )}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            aria-pressed={selection === "exclude"}
            aria-label={`Exclude cluster ${display}`}
            className={cn(
              "min-w-9 px-2 font-bold text-white",
              compact ? "h-7 text-[10px]" : "text-xs md:px-3",
              selection === "exclude"
                ? "ring-2 ring-ring ring-offset-1 ring-offset-background"
                : "opacity-70 hover:opacity-100"
            )}
            onClick={(e) => {
              e.stopPropagation();
              onMark("exclude");
            }}
          >
            {compact ? (
              "Ex"
            ) : (
              <>
                <span className="md:hidden">Ex</span>
                <span className="hidden md:inline">EXCLUDE</span>
              </>
            )}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
