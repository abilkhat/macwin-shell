import { Maximize2, Minus, X } from "lucide-react";

interface Props {
  onClose: () => void;
  onMinimize?: () => void;
  onMaximize?: () => void;
  hideMinimize?: boolean;
  hideMaximize?: boolean;
}

export function TrafficLights({
  onClose,
  onMinimize,
  onMaximize,
  hideMinimize,
  hideMaximize,
}: Props) {
  return (
    <div className="traffic-lights">
      <button
        className="traffic-btn traffic-close"
        title="Закрыть"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        <X size={8} strokeWidth={3} />
      </button>
      {!hideMinimize && (
        <button
          className="traffic-btn traffic-minimize"
          title="Свернуть"
          onClick={(e) => {
            e.stopPropagation();
            onMinimize?.();
          }}
        >
          <Minus size={8} strokeWidth={3} />
        </button>
      )}
      {!hideMaximize && (
        <button
          className="traffic-btn traffic-maximize"
          title="Развернуть"
          onClick={(e) => {
            e.stopPropagation();
            onMaximize?.();
          }}
        >
          <Maximize2 size={7} strokeWidth={3} />
        </button>
      )}
    </div>
  );
}
