import { useEffect, useMemo, useState, type Ref } from "react";
import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Loader2 } from "lucide-react";
import type { HstRecord } from "@/api";
import { ClusterMarkControl } from "@/components/ClusterMarkControl";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import type { ClusterSelection } from "@/clusterSelection";
import { selectionOf } from "@/clusterSelection";
import { cn } from "@/lib/utils";
import { pickObservationImage, exhaustedImageFeedback, PROPRIETARY_DATA_MESSAGE } from "@/observationImages";
import { formatRaDec } from "@/formatters";
import type { RowLinkState } from "@/resolveLinkState";

type Props = {
  rows: HstRecord[];
  linkState: Record<string, RowLinkState>;
  selectedIds: Set<string>;
  brokenImages: Set<string>;
  loading: boolean;
  resolvingLinks: boolean;
  scrollParentRef?: Ref<HTMLDivElement>;
  appliedInclude: Set<string>;
  appliedExclude: Set<string>;
  onToggleSelected: (publisherId: string, checked: boolean) => void;
  onMarkBroken: (url: string | null | undefined) => void;
  onThumbMouseEnter: (record: HstRecord) => void;
  onThumbMouseLeave: () => void;
  onThumbClick: (record: HstRecord) => void;
  onRowClick: (publisherId: string) => void;
  onMarkCluster: (label: string, kind: "include" | "exclude") => void;
};

type ThumbProps = {
  record: HstRecord;
  state?: RowLinkState;
  resolvingLinks: boolean;
  brokenImages: Set<string>;
  onMarkBroken: (url: string | null | undefined) => void;
  onThumbMouseEnter: (record: HstRecord) => void;
  onThumbMouseLeave: () => void;
  onThumbClick: (record: HstRecord) => void;
  size?: "sm" | "lg";
};

function ThumbCell({
  record,
  state,
  resolvingLinks,
  brokenImages,
  onMarkBroken,
  onThumbMouseEnter,
  onThumbMouseLeave,
  onThumbClick,
  size = "sm",
}: ThumbProps) {
  const id = record.publisherId;
  const imgUrl = pickObservationImage(record, {
    prefer: "thumb",
    broken: brokenImages,
  });
  const [imgLoaded, setImgLoaded] = useState(false);
  const box =
    size === "lg"
      ? "relative aspect-square w-full overflow-hidden rounded-xl bg-muted"
      : "relative size-[50px] overflow-hidden rounded-md bg-muted";
  const place =
    size === "lg"
      ? "grid aspect-square w-full place-items-center rounded-xl bg-muted"
      : "grid size-[50px] place-items-center rounded-md bg-muted";

  useEffect(() => {
    setImgLoaded(false);
  }, [imgUrl]);

  const linkPending =
    state?.status === "loading" || (!state && resolvingLinks) || (!imgUrl && resolvingLinks);

  if (linkPending && !imgUrl) {
    return (
      <div className={place}>
        <Loader2 className="size-4 animate-spin text-muted-foreground sm:size-5" />
      </div>
    );
  }

  if (imgUrl) {
    return (
      <div
        role="button"
        tabIndex={0}
        className={cn(box, "cursor-zoom-in")}
        onMouseEnter={() => onThumbMouseEnter(record)}
        onMouseLeave={onThumbMouseLeave}
        onClick={(e) => {
          e.stopPropagation();
          onThumbClick(record);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            e.stopPropagation();
            onThumbClick(record);
          }
        }}
      >
        {!imgLoaded ? (
          <div className="absolute inset-0 grid place-items-center">
            <Loader2 className="size-4 animate-spin text-muted-foreground sm:size-5" />
          </div>
        ) : null}
        <img
          className={
            imgLoaded ? "size-full object-cover" : "size-full object-cover opacity-0"
          }
          src={imgUrl}
          alt={id}
          decoding="async"
          onLoad={() => setImgLoaded(true)}
          onError={() => onMarkBroken(imgUrl)}
        />
      </div>
    );
  }

  if (state?.status === "empty") {
    return (
      <div
        className={cn(
          place,
          "px-1 text-center text-[10px] font-semibold leading-tight text-muted-foreground"
        )}
      >
        No preview
      </div>
    );
  }

  if (state?.status === "error") {
    return (
      <div
        className={cn(
          place,
          "px-1 text-center text-[10px] font-semibold leading-tight text-destructive"
        )}
        title={state.message ?? "DataLink error"}
      >
        Error
      </div>
    );
  }

  const feedback = exhaustedImageFeedback(record, brokenImages, "thumb");
  if (feedback === "proprietary") {
    return (
      <div
        className={cn(
          place,
          "px-1 text-center text-[9px] font-semibold leading-tight text-warning-foreground"
        )}
        title={PROPRIETARY_DATA_MESSAGE}
      >
        Proprietary
      </div>
    );
  }

  return (
    <div className={cn(place, "text-[11px] text-muted-foreground")}>—</div>
  );
}

function FitsLink({
  record,
  state,
  resolvingLinks,
}: {
  record: HstRecord;
  state?: RowLinkState;
  resolvingLinks: boolean;
}) {
  const fitsUrl = record.fitsUrl;
  const packageUrl = record.packageUrl;

  if (state?.status === "loading" || (!state && resolvingLinks)) {
    return <span className="text-muted-foreground">…</span>;
  }

  if (fitsUrl) {
    return (
      <a
        className="font-semibold text-primary underline-offset-2 hover:underline"
        href={fitsUrl}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        FITS
      </a>
    );
  }

  if (state && packageUrl) {
    return (
      <a
        className="font-semibold text-foreground underline-offset-2 hover:underline"
        href={packageUrl}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => e.stopPropagation()}
      >
        Pkg
      </a>
    );
  }

  if (state?.status === "ready" || state?.status === "empty" || state?.status === "error") {
    return <span className="text-muted-foreground">No FITS</span>;
  }

  return <span className="text-muted-foreground">—</span>;
}

function ObservationCard({
  record,
  state,
  selected,
  resolvingLinks,
  brokenImages,
  onToggleSelected,
  onMarkBroken,
  onThumbMouseEnter,
  onThumbMouseLeave,
  onThumbClick,
  onRowClick,
  clusterSelection,
  onMarkCluster,
}: {
  record: HstRecord;
  state?: RowLinkState;
  selected: boolean;
  resolvingLinks: boolean;
  brokenImages: Set<string>;
  onToggleSelected: (publisherId: string, checked: boolean) => void;
  onMarkBroken: (url: string | null | undefined) => void;
  onThumbMouseEnter: (record: HstRecord) => void;
  onThumbMouseLeave: () => void;
  onThumbClick: (record: HstRecord) => void;
  onRowClick: (publisherId: string) => void;
  clusterSelection: ClusterSelection;
  onMarkCluster: (label: string, kind: "include" | "exclude") => void;
}) {
  const id = record.publisherId;
  const label = record.clusterLabel;

  return (
    <article
      className="cursor-pointer overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-colors hover:bg-muted/40"
      onClick={() => onRowClick(id)}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Checkbox
            checked={selected}
            onCheckedChange={(value) => onToggleSelected(id, value === true)}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Select ${id}`}
          />
          <ClusterMarkControl
            className="min-w-0 flex-1"
            label={label}
            selection={clusterSelection}
            compact
            onMark={(kind) => {
              if (label) onMarkCluster(label, kind);
            }}
          />
        </div>
        <FitsLink record={record} state={state} resolvingLinks={resolvingLinks} />
      </div>
      <div className="p-3">
        <ThumbCell
          record={record}
          state={state}
          resolvingLinks={resolvingLinks}
          brokenImages={brokenImages}
          onMarkBroken={onMarkBroken}
          onThumbMouseEnter={onThumbMouseEnter}
          onThumbMouseLeave={onThumbMouseLeave}
          onThumbClick={onThumbClick}
          size="lg"
        />
        <dl className="mt-3 grid gap-1.5 text-sm">
          <div className="grid grid-cols-[5.5rem_1fr] gap-2">
            <dt className="text-muted-foreground">target</dt>
            <dd className="truncate font-medium text-foreground">
              {record.targetName || "—"}
            </dd>
          </div>
          <div className="grid grid-cols-[5.5rem_1fr] gap-2">
            <dt className="text-muted-foreground">instrument</dt>
            <dd className="truncate font-medium text-foreground">
              {record.instrumentName || "—"}
            </dd>
          </div>
          <div className="grid grid-cols-[5.5rem_1fr] gap-2">
            <dt className="text-muted-foreground">filter</dt>
            <dd className="truncate font-medium text-foreground">
              {record.filterName || "—"}
            </dd>
          </div>
          <div className="grid grid-cols-[5.5rem_1fr] gap-2">
            <dt className="text-muted-foreground">ra / dec</dt>
            <dd className="truncate font-mono text-xs text-foreground">
              {formatRaDec(record.ra, record.dec)}
            </dd>
          </div>
          <div className="grid grid-cols-[5.5rem_1fr] gap-2">
            <dt className="text-muted-foreground">publisher</dt>
            <dd className="break-all font-mono text-[11px] leading-snug text-foreground">
              {id}
            </dd>
          </div>
        </dl>
      </div>
    </article>
  );
}

export function ObservationTable({
  rows,
  linkState,
  selectedIds,
  brokenImages,
  loading,
  resolvingLinks,
  scrollParentRef,
  appliedInclude,
  appliedExclude,
  onToggleSelected,
  onMarkBroken,
  onThumbMouseEnter,
  onThumbMouseLeave,
  onThumbClick,
  onRowClick,
  onMarkCluster,
}: Props) {
  const columns = useMemo<ColumnDef<HstRecord>[]>(
    () => [
      {
        id: "select",
        header: "",
        cell: ({ row }) => {
          const id = row.original.publisherId;
          return (
            <Checkbox
              checked={selectedIds.has(id)}
              onCheckedChange={(value) => onToggleSelected(id, value === true)}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Select ${id}`}
            />
          );
        },
      },
      {
        id: "thumbnail",
        header: "thumb",
        cell: ({ row }) => (
          <ThumbCell
            record={row.original}
            state={linkState[row.original.publisherId]}
            resolvingLinks={resolvingLinks}
            brokenImages={brokenImages}
            onMarkBroken={onMarkBroken}
            onThumbMouseEnter={onThumbMouseEnter}
            onThumbMouseLeave={onThumbMouseLeave}
            onThumbClick={onThumbClick}
          />
        ),
      },
      {
        id: "fits",
        header: "FITS",
        cell: ({ row }) => (
          <FitsLink
            record={row.original}
            state={linkState[row.original.publisherId]}
            resolvingLinks={resolvingLinks}
          />
        ),
      },
      {
        id: "clusterLabel",
        header: "clusterLabel",
        cell: ({ row }) => {
          const label = row.original.clusterLabel;
          const selection = label
            ? selectionOf(label, appliedInclude, appliedExclude)
            : "none";
          return (
            <ClusterMarkControl
              label={label}
              selection={selection}
              compact
              onMark={(kind) => {
                if (label) onMarkCluster(label, kind);
              }}
            />
          );
        },
      },
      { accessorKey: "publisherId", header: "publisherId" },
      { accessorKey: "targetName", header: "targetName" },
      { accessorKey: "instrumentName", header: "instrumentName" },
      { accessorKey: "proposalId", header: "proposalId" },
      {
        id: "filterName",
        header: "filter",
        cell: ({ row }) => row.original.filterName ?? "—",
      },
      {
        id: "coords",
        header: "ra / dec",
        cell: ({ row }) => formatRaDec(row.original.ra, row.original.dec),
      },
    ],
    [
      appliedExclude,
      appliedInclude,
      brokenImages,
      linkState,
      onMarkBroken,
      onMarkCluster,
      onThumbMouseEnter,
      onThumbMouseLeave,
      onThumbClick,
      onToggleSelected,
      resolvingLinks,
      selectedIds,
    ]
  );

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const colCount = columns.length;
  const showEmpty = !loading && rows.length === 0;

  return (
    <div
      ref={scrollParentRef}
      className="min-h-[280px] max-h-[70vh] overflow-x-auto overflow-y-auto rounded-xl border border-border bg-card"
    >
      {/* Mobile cards */}
      <div className="space-y-3 p-3 md:hidden">
        {loading && rows.length === 0
          ? Array.from({ length: 4 }, (_, i) => (
              <div key={`sk-card-${i}`} className="overflow-hidden rounded-xl border border-border">
                <div className="flex items-center gap-2 border-b px-3 py-2">
                  <Skeleton className="size-4" />
                  <Skeleton className="h-4 w-24" />
                </div>
                <div className="p-3">
                  <Skeleton className="aspect-square w-full rounded-xl" />
                  <div className="mt-3 space-y-2">
                    <Skeleton className="h-4 w-[75%]" />
                    <Skeleton className="h-4 w-1/2" />
                  </div>
                </div>
              </div>
            ))
          : showEmpty
            ? (
              <div className="rounded-xl border border-border px-4 py-16 text-center text-sm text-muted-foreground">
                <p className="font-semibold text-foreground">No observations match</p>
                <p className="mt-1">
                  Try clearing filters or adjusting cluster include/exclude.
                </p>
              </div>
            )
            : rows.map((record) => {
                const label = record.clusterLabel;
                const clusterSelection = label
                  ? selectionOf(label, appliedInclude, appliedExclude)
                  : "none";
                return (
                  <ObservationCard
                    key={record.publisherId}
                    record={record}
                    state={linkState[record.publisherId]}
                    selected={selectedIds.has(record.publisherId)}
                    resolvingLinks={resolvingLinks}
                    brokenImages={brokenImages}
                    onToggleSelected={onToggleSelected}
                    onMarkBroken={onMarkBroken}
                    onThumbMouseEnter={onThumbMouseEnter}
                    onThumbMouseLeave={onThumbMouseLeave}
                    onThumbClick={onThumbClick}
                    onRowClick={onRowClick}
                    clusterSelection={clusterSelection}
                    onMarkCluster={onMarkCluster}
                  />
                );
              })}
      </div>

      {/* Desktop table */}
      <table className="hidden w-full min-w-[1200px] border-collapse text-left text-[13px] md:table">
        <thead>
          {table.getHeaderGroups().map((headerGroup) => (
            <tr key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <th
                  key={header.id}
                  className="sticky top-0 z-[1] border-b border-border bg-muted px-2.5 py-2.5 font-semibold text-foreground"
                >
                  {header.isPlaceholder
                    ? null
                    : flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          {loading && rows.length === 0
            ? Array.from({ length: 8 }, (_, i) => (
                <tr key={`sk-${i}`} className="border-b">
                  <td className="px-2.5 py-2.5">
                    <Skeleton className="size-4" />
                  </td>
                  <td className="px-2.5 py-2.5">
                    <Skeleton className="size-[50px]" />
                  </td>
                  {Array.from({ length: 8 }, (_, j) => (
                    <td key={j} className="px-2.5 py-2.5">
                      <Skeleton className="h-4 w-24" />
                    </td>
                  ))}
                </tr>
              ))
            : showEmpty
              ? (
                <tr>
                  <td
                    colSpan={colCount}
                    className="px-2.5 py-16 text-center text-sm text-muted-foreground"
                  >
                    <p className="font-semibold text-foreground">No observations match</p>
                    <p className="mt-1">
                      Try clearing filters or adjusting cluster include/exclude.
                    </p>
                  </td>
                </tr>
              )
            : table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="cursor-pointer border-b border-border hover:bg-muted/70"
                  onClick={() => onRowClick(row.original.publisherId)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="align-top px-2.5 py-2.5">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
}
