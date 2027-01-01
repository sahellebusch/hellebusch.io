import {
  CHAT_IMAGE_BYTES_MAX,
  type ChatImage,
  type ChatImageMediaType,
} from "@house/contract";

const JPEG = [0xff, 0xd8, 0xff];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export type DecodedChatImage = {
  readonly mediaType: ChatImageMediaType;
  readonly data: Buffer;
};

export function decodeChatImage(image: ChatImage): DecodedChatImage {
  let bytes: Buffer;
  try {
    bytes = Buffer.from(image.data, "base64");
  } catch {
    throw new Error("Use a JPEG, PNG, or WebP photo.");
  }
  if (!bytes.length || bytes.length > CHAT_IMAGE_BYTES_MAX) {
    throw new Error("Keep each photo under 1.5 MB.");
  }
  if (!matchesMediaType(bytes, image.mediaType)) {
    throw new Error("Use a JPEG, PNG, or WebP photo.");
  }
  return { mediaType: image.mediaType, data: bytes };
}

export function decodeChatImages(
  images: readonly ChatImage[] | undefined,
): DecodedChatImage[] {
  return (images ?? []).map(decodeChatImage);
}

function matchesMediaType(
  bytes: Buffer,
  mediaType: ChatImageMediaType,
): boolean {
  if (mediaType === "image/jpeg") return startsWith(bytes, JPEG);
  if (mediaType === "image/png") return startsWith(bytes, PNG);
  return (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function startsWith(bytes: Buffer, signature: readonly number[]): boolean {
  return (
    bytes.length >= signature.length &&
    signature.every((value, index) => bytes[index] === value)
  );
}
