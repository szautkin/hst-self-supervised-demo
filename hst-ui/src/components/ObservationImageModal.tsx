import { useMemo } from "react";
import type { HstRecord } from "@/api";
import { ClusterMarkControl } from "@/components/ClusterMarkControl";
import { ObservationImageViewer } from "@/components/ObservationImageViewer";
import {
  ObservationIdFields,
  ObservationImagePanel,
  ObservationModalShell,
  OBSERVATION_IMAGE_STAGE_CLASS,
} from "@/components/ObservationModalShell";
import type { ClusterSelection } from "@/clusterSelection";
import {
  observationImageCandidates,
  pickObservationImage,
  exhaustedImageFeedback,
  PROPRIETARY_DATA_MESSAGE,
} from "@/observationImages";

type Props = {
  record: HstRecord;
  onClose: () => void;
  onBroken: (url: string) => void;
  brokenImages?: Set<string>;
  clusterSelection: ClusterSelection;
  onMarkCluster: (label: string, kind: "include" | "exclude") => void;
};

export function ObservationImageModal({
  record,
  onClose,
  onBroken,
  brokenImages,
  clusterSelection,
  onMarkCluster,
}: Props) {
  const candidates = useMemo(
    () => observationImageCandidates(record, "preview"),
    [record]
  );

  const activeUrl = useMemo(() => {
    const picked = pickObservationImage(record, {
      prefer: "preview",
      broken: brokenImages,
    });
    if (picked) return picked;
    return candidates.find((url) => !brokenImages?.has(url)) ?? null;
  }, [record, brokenImages, candidates]);

  const emptyMessage =
    exhaustedImageFeedback(record, brokenImages ?? new Set(), "preview") === "proprietary"
      ? PROPRIETARY_DATA_MESSAGE
      : "No images";

  const observationId = record.obsId || "—";
  const productId = record.productId || "—";
  const publisherId = record.publisherId || "—";
  const clusterLabel = record.clusterLabel?.trim() || null;

  return (
    <ObservationModalShell
      title={`Observation preview ${observationId}`}
      onClose={onClose}
      image={
        <ObservationImagePanel>
          <ObservationImageViewer
            src={activeUrl}
            alt={publisherId}
            onBroken={onBroken}
            emptyMessage={emptyMessage}
            stageClassName={OBSERVATION_IMAGE_STAGE_CLASS}
          />
        </ObservationImagePanel>
      }
      body={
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
            publisherId={publisherId}
          />
        </>
      }
    />
  );
}
