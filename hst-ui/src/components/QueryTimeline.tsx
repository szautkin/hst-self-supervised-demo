import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { QuerySnapshot } from "@/queryTimeline";

type Props = {
  history: QuerySnapshot[];
  index: number;
  disabled?: boolean;
  onBack: () => void;
  onForward: () => void;
  onJump: (index: number) => void;
};

export function QueryTimeline({ history, index, disabled, onBack, onForward, onJump }: Props) {
  return (
    <div className="mb-4 border-b pb-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={onBack} disabled={disabled || index <= 0}>
          ◄
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={onForward}
          disabled={disabled || index >= history.length - 1}
        >
          ►
        </Button>
        <span className="text-sm font-semibold text-foreground">
          Query timeline {index + 1}/{history.length}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        {history.map((snap, i) => (
          <button key={snap.id} type="button" disabled={disabled || i === index} onClick={() => onJump(i)}>
            <Badge variant={i === index ? "default" : "secondary"} className="max-w-[240px] truncate">
              {snap.note}
            </Badge>
          </button>
        ))}
      </div>
    </div>
  );
}
