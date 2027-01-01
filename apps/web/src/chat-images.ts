import {
  CHAT_IMAGE_BASE64_MAX,
  CHAT_IMAGE_BYTES_MAX,
  CHAT_IMAGE_MAX,
  chatImageMediaTypes,
  type ChatImage,
  type ChatImageMediaType,
} from "@house/contract";

const MAX_EDGE = 1600;
const MIN_EDGE = 960;
const JPEG_QUALITIES = [0.82, 0.72, 0.62, 0.5];
const ACCEPT = chatImageMediaTypes.join(",");

export const chatImageAccept = ACCEPT;

export function isChatImageFile(file: File): boolean {
  return chatImageMediaTypes.includes(file.type as ChatImageMediaType);
}

export async function filesToChatImages(
  files: Iterable<File>,
  existing = 0,
): Promise<ChatImage[]> {
  const images: ChatImage[] = [];
  for (const file of files) {
    if (existing + images.length >= CHAT_IMAGE_MAX) break;
    if (!isChatImageFile(file)) {
      throw new Error("Use a JPEG, PNG, or WebP photo.");
    }
    images.push(await fileToChatImage(file));
  }
  return images;
}

export function clipboardImageFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  return [...data.files].filter(isChatImageFile);
}

export function chatImageSrc(image: ChatImage): string {
  return `data:${image.mediaType};base64,${image.data}`;
}

async function fileToChatImage(file: File): Promise<ChatImage> {
  const bitmap = await createImageBitmap(file);
  try {
    let edge = MAX_EDGE;
    let canvas = drawBitmap(bitmap, edge);
    if (file.type === "image/png") {
      const png = await canvasBlob(canvas, "image/png");
      if (fitsLimit(png)) {
        return { mediaType: "image/png", data: await blobToBase64(png) };
      }
    }
    while (edge >= MIN_EDGE) {
      canvas = drawBitmap(bitmap, edge);
      for (const quality of JPEG_QUALITIES) {
        const jpeg = await canvasBlob(canvas, "image/jpeg", quality);
        if (fitsLimit(jpeg)) {
          return { mediaType: "image/jpeg", data: await blobToBase64(jpeg) };
        }
      }
      edge = Math.round(edge * 0.8);
    }
    throw new Error("Couldn’t compress that photo enough. Try a smaller one.");
  } finally {
    bitmap.close();
  }
}

function drawBitmap(bitmap: ImageBitmap, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Couldn’t read that photo.");
  context.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

function fitsLimit(blob: Blob) {
  return (
    blob.size <= CHAT_IMAGE_BYTES_MAX &&
    Math.ceil(blob.size / 3) * 4 <= CHAT_IMAGE_BASE64_MAX
  );
}

function canvasBlob(
  canvas: HTMLCanvasElement,
  mediaType: ChatImageMediaType,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error("Couldn’t read that photo."));
        else resolve(blob);
      },
      mediaType,
      quality,
    );
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
