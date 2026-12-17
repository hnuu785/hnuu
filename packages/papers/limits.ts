// Applies to the original and to the complete PDF after adding annotations.
export const MAX_PDF_MIB = 100;
export const MAX_BYTES = MAX_PDF_MIB * 1024 * 1024;

export function remainingBytes(mode: "append" | "full", originalSize: number) {
  return mode === "append" ? MAX_BYTES - originalSize : MAX_BYTES;
}
