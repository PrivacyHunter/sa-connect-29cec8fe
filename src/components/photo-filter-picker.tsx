import { cn } from "@/lib/utils";
import { PHOTO_FILTERS, photoFilterCss, type PhotoFilterId } from "@/lib/photo-filters";

/**
 * Horizontal strip of filter thumbnails (Snapchat-style). Each thumb is the
 * user's own photo with that filter previewed via CSS + tint wash; the
 * chosen filter is baked into the file on Apply (see photo-filters.ts).
 */
export function PhotoFilterPicker({
  imageUrl,
  value,
  onChange,
}: {
  imageUrl: string;
  value: PhotoFilterId;
  onChange: (id: PhotoFilterId) => void;
}) {
  return (
    <div
      className="-mx-1 flex gap-3 overflow-x-auto px-1 py-1"
      role="radiogroup"
      aria-label="Photo filters"
    >
      {PHOTO_FILTERS.map((filter) => {
        const selected = filter.id === value;
        return (
          <button
            key={filter.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(filter.id)}
            className="flex shrink-0 flex-col items-center gap-1"
          >
            <span
              className={cn(
                "relative block h-16 w-16 overflow-hidden rounded-xl ring-offset-2 ring-offset-background transition",
                selected ? "ring-2 ring-gold" : "ring-1 ring-border",
              )}
            >
              <img
                src={imageUrl}
                alt=""
                draggable={false}
                className="h-full w-full object-cover"
                style={{ filter: photoFilterCss(filter) }}
              />
              {filter.tint && (
                <span
                  className="pointer-events-none absolute inset-0 mix-blend-soft-light"
                  style={{ backgroundColor: filter.tint.color, opacity: filter.tint.alpha }}
                />
              )}
              {filter.glow && (
                <img
                  src={imageUrl}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 mix-blend-screen"
                  style={{ filter: "blur(6px) brightness(1.15)" }}
                />
              )}
            </span>
            <span
              className={cn(
                "text-[11px] leading-none",
                selected ? "font-semibold text-gold" : "text-muted-foreground",
              )}
            >
              {filter.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
