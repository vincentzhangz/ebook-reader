export function mimeFromCoverBytes(bytes: Uint8Array): string | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) {
    return "image/gif";
  }
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) {
    return "image/webp";
  }
  return null;
}

export function coverFileNameForBytes(bytes: Uint8Array): string {
  const mime = mimeFromCoverBytes(bytes);
  switch (mime) {
    case "image/png":
      return "cover.png";
    case "image/gif":
      return "cover.gif";
    case "image/webp":
      return "cover.webp";
    case "image/jpeg":
      return "cover.jpg";
    default:
      return "cover.bin";
  }
}
