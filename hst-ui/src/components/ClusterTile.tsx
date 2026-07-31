import { memo, useEffect, useState } from "react";
import { Ban } from "lucide-react";
import { cn } from "@/lib/utils";
import { thumbUrlForCluster, type ClusterSelection } from "@/clusterSelection";
import type { ClusterFacet } from "@/api";

type TileSize = "sm" | "lg" | "responsive";

type Props = {
  item: ClusterFacet;
  selection: ClusterSelection;
  disabled?: boolean;
  /** Param-filtered-out / non-interactive gray state (distinct from dialog loading disabled). */
  inactive?: boolean;
  /**
   * sm = 146px; lg = large tile; responsive = lg below md, sm from md up.
   */
  size?: TileSize;
  onToggle: (label: string) => void;
};

function ClusterTileInner({
  item,
  selection,
  disabled,
  inactive,
  size = "sm",
  onToggle,
}: Props) {
  const src = thumbUrlForCluster(item.clusterLabel, item.sampleImagePath);
  const [broken, setBroken] = useState(false);
  const locked = Boolean(disabled || inactive);

  useEffect(() => {
    setBroken(false);
  }, [src]);

  return (
    <button
      type="button"
      disabled={locked}
      onClick={() => onToggle(item.clusterLabel)}
      title={
        inactive
          ? `cluster ${item.clusterLabel} · filtered out by params · ${item.memberCount} members`
          : `cluster ${item.clusterLabel} · ${item.memberCount} members`
      }
      data-state={selection}
      data-inactive={inactive ? "true" : undefined}
      className={cn(
        "relative overflow-hidden bg-image-stage text-left transition-transform duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        size === "sm" && "size-[146px] rounded-md",
        size === "lg" && "aspect-square w-full max-w-[364px] rounded-xl",
        size === "responsive" &&
          "aspect-square w-full max-w-[364px] rounded-xl md:size-[146px] md:max-w-none md:rounded-md",
        selection === "none" && "ring-1 ring-border",
        selection === "include" &&
          "z-10 scale-[1.03] ring-2 ring-accent shadow-[0_0_12px_color-mix(in_srgb,var(--accent)_40%,transparent)]",
        selection === "exclude" && "cluster-tile-exclude-ring",
        inactive &&
          "cursor-not-allowed opacity-40 grayscale scale-100 shadow-none ring-1 ring-border",
        locked && !inactive && "cursor-not-allowed opacity-60"
      )}
    >
      <span className="absolute inset-0 overflow-hidden rounded-[inherit]">
        {!broken ? (
          <img
            src={src}
            alt={`cluster ${item.clusterLabel}`}
            width={280}
            height={280}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover"
            onError={() => setBroken(true)}
          />
        ) : (
          <span
            className={cn(
              "absolute inset-0 grid place-items-center font-extrabold text-image-stage-foreground",
              size === "sm" ? "text-xl" : "text-4xl md:text-xl"
            )}
          >
            {item.clusterLabel}
          </span>
        )}
      </span>

      {selection === "exclude" && !inactive ? (
        <span
          className="pointer-events-none absolute inset-0 z-[3] grid place-items-center"
          aria-hidden
        >
          <span
            className={cn(
              "grid place-items-center rounded-full",
              size === "sm" ? "size-10" : "size-14 md:size-10"
            )}
            style={{ backgroundColor: "var(--cluster-icon-backdrop)" }}
          >
            <Ban
              className={cn(size === "sm" ? "size-7" : "size-9 md:size-7")}
              strokeWidth={2.5}
              style={{ color: "var(--cluster-ribbon-exclude)" }}
            />
          </span>
        </span>
      ) : null}

      <span
        className={cn(
          "cluster-tile-label-top absolute inset-x-0 top-0 z-[2] rounded-t-[inherit] px-1.5 text-right font-semibold leading-tight",
          /* ~50% taller than previous 9px / py-0.5 ribbon */
          size === "sm" ? "py-[3px] text-[14px]" : "py-1 text-[18px] md:py-[3px] md:text-[14px]"
        )}
      >
        total: {item.memberCount}
      </span>
      <span
        className={cn(
          "cluster-tile-label-bottom absolute inset-x-0 bottom-0 z-[2] rounded-b-[inherit] px-1.5 text-left font-semibold leading-tight",
          size === "sm" ? "py-[3px] text-[14px]" : "py-1 text-[18px] md:py-[3px] md:text-[14px]"
        )}
      >
        cluster: {item.clusterLabel}
      </span>
    </button>
  );
}

export const ClusterTile = memo(ClusterTileInner);
