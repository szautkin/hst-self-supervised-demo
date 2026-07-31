import { useEffect, useMemo, useState } from "react";
import {
  fetchObservationDetail,
  type HstRecord,
  type LinkResolveStatus,
  type ObservationDetailResp,
} from "@/api";
import { ClusterMarkControl } from "@/components/ClusterMarkControl";
import { ObservationImageViewer } from "@/components/ObservationImageViewer";
import {
  ObservationIdFields,
  ObservationImagePanel,
  ObservationModalShell,
  OBSERVATION_IMAGE_STAGE_CLASS,
} from "@/components/ObservationModalShell";
import { Button } from "@/components/ui/button";
import type { ClusterSelection } from "@/clusterSelection";
import { pickObservationImage, exhaustedImageFeedback, PROPRIETARY_DATA_MESSAGE } from "@/observationImages";
import { formatObservationField } from "@/formatters";
import { Loader2 } from "lucide-react";

type Props = {
  publisherId: string;
  seed?: HstRecord | null;
  onClose: () => void;
  brokenImages: Set<string>;
  onBroken: (url: string) => void;
  clusterSelection: ClusterSelection;
  onMarkCluster: (label: string, kind: "include" | "exclude") => void;
};

const META_KEYS = [
  "cluster_label",
  "obs_id",
  "product_id",
  "target_name",
  "instrument",
  "filter",
  "proposal_id",
  "pi_name",
  "ra",
  "dec",
  "collection",
  "obs_type",
  "data_type",
  "intent",
  "publisher_id",
] as const;

function linkStatus(
  detail: ObservationDetailResp | null,
  loading: boolean,
  error: string | null
): LinkResolveStatus | "loading" | "idle" {
  if (loading) return "loading";
  if (error) return "error";
  if (!detail) return "idle";
  return detail.links.status;
}

export function ObservationDetailDialog({
  publisherId,
  seed,
  onClose,
  brokenImages,
  onBroken,
  clusterSelection,
  onMarkCluster,
}: Props) {
  const [detail, setDetail] = useState<ObservationDetailResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setDetail(null);

    void (async () => {
      try {
        const resp = await fetchObservationDetail(publisherId);
        if (!cancelled) setDetail(resp);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load detail");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [publisherId]);

  const status = linkStatus(detail, loading, error);

  const imageRecord = useMemo(() => {
    if (!detail) {
      return {
        previewUrl: seed?.previewUrl ?? null,
        thumbnailUrl: seed?.thumbnailUrl ?? null,
        imageUrls: seed?.imageUrls ?? [],
        imageLinks: seed?.imageLinks ?? [],
      };
    }
    return {
      previewUrl: detail.links.previewUrl ?? seed?.previewUrl ?? null,
      thumbnailUrl: detail.links.thumbnailUrl ?? seed?.thumbnailUrl ?? null,
      imageUrls: seed?.imageUrls ?? [],
      imageLinks: detail.links.all ?? seed?.imageLinks ?? [],
    };
  }, [detail, seed]);

  const imgUrl = useMemo(
    () => pickObservationImage(imageRecord, { prefer: "preview", broken: brokenImages }),
    [imageRecord, brokenImages]
  );

  const imageFeedback = useMemo(
    () => exhaustedImageFeedback(imageRecord, brokenImages, "preview"),
    [imageRecord, brokenImages]
  );

  const fitsUrl = detail?.links.fitsUrl ?? seed?.fitsUrl ?? null;
  const packageUrl = detail?.links.packageUrl ?? seed?.packageUrl ?? null;
  const observation = detail?.observation ?? null;

  const observationId = String(observation?.obs_id ?? seed?.obsId ?? "") || "—";
  const productId = String(observation?.product_id ?? seed?.productId ?? "") || "—";
  const headerPublisherId = String(observation?.publisher_id ?? publisherId ?? "") || "—";
  const clusterLabel = String(observation?.cluster_label ?? seed?.clusterLabel ?? "").trim() || null;

  const metaRows = useMemo(() => {
    if (!observation) {
      if (!seed) return [];
      return [
        ["obs_id", seed.obsId],
        ["target_name", seed.targetName],
        ["instrument", seed.instrumentName],
        ["filter", seed.filterName],
        ["proposal_id", seed.proposalId],
        ["ra", seed.ra],
        ["dec", seed.dec],
        ["publisher_id", seed.publisherId],
      ] as Array<[string, unknown]>;
    }
    return META_KEYS.filter((key) => key !== "cluster_label")
      .map((key) => [key, observation[key]] as [string, unknown])
      .filter(([, value]) => value != null && value !== "");
  }, [observation, seed]);

  const emptyMessage =
    status === "error" || error
      ? error || detail?.links.message || "DataLink error"
      : imageFeedback === "proprietary"
        ? PROPRIETARY_DATA_MESSAGE
        : "No preview";

  const image = (
    <ObservationImagePanel>
      {imgUrl ? (
        <ObservationImageViewer
          src={imgUrl}
          alt={publisherId}
          onBroken={onBroken}
          emptyMessage={emptyMessage}
          stageClassName={OBSERVATION_IMAGE_STAGE_CLASS}
        />
      ) : status === "loading" ? (
        <div
          className={`grid flex-1 place-items-center ${OBSERVATION_IMAGE_STAGE_CLASS}`}
        >
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div
          className={`grid flex-1 place-items-center px-3 text-center text-sm font-semibold text-muted-foreground ${OBSERVATION_IMAGE_STAGE_CLASS}`}
        >
          {emptyMessage}
        </div>
      )}
    </ObservationImagePanel>
  );

  const body = (
    <>
      <ClusterMarkControl
        label={clusterLabel}
        selection={clusterSelection}
        onMark={(kind) => {
          if (clusterLabel) onMarkCluster(clusterLabel, kind);
        }}
      />
      <ObservationIdFields
        observationId={observationId}
        productId={productId}
        publisherId={headerPublisherId}
      />
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {loading && metaRows.length === 0 ? (
          <div className="col-span-2 flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading metadata…
          </div>
        ) : null}
        {metaRows.map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="font-medium text-muted-foreground">{key}</dt>
            <dd className="break-all font-mono text-foreground">
              {formatObservationField(key, value)}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );

  const actions = (
    <div className="flex shrink-0 flex-wrap justify-center gap-2 md:justify-start">
      {fitsUrl ? (
        <Button asChild>
          <a href={fitsUrl} target="_blank" rel="noreferrer">
            Open FITS
          </a>
        </Button>
      ) : null}
      {packageUrl ? (
        <Button variant="outline" asChild>
          <a href={packageUrl} target="_blank" rel="noreferrer">
            Package
          </a>
        </Button>
      ) : null}
      {!fitsUrl && !loading ? (
        <span className="self-center text-xs text-muted-foreground">No FITS link</span>
      ) : null}
    </div>
  );

  return (
    <ObservationModalShell
      title={`Observation ${observationId}`}
      onClose={onClose}
      image={image}
      body={body}
      actions={actions}
    />
  );
}
