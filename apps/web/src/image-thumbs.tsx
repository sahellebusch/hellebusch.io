import { X } from "lucide-react";
import type { ChatImage } from "@house/contract";
import { Button } from "@house/ui/components/button";
import { chatImageSrc } from "./chat-images";

export function ImageThumbs({
  images,
  onRemove,
}: {
  images: readonly ChatImage[];
  onRemove?: (index: number) => void;
}) {
  if (!images.length) return null;
  return (
    <ul className="image-thumbs">
      {images.map((image) => (
        <li key={image.data}>
          <img src={chatImageSrc(image)} alt="" />
          {onRemove ? (
            <Button
              type="button"
              size="icon-sm"
              variant="secondary"
              aria-label="Remove photo"
              onClick={() =>
                onRemove(images.findIndex((item) => item.data === image.data))
              }
            >
              <X />
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
