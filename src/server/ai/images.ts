// A picture sent to a model that can see: which kinds are taken and how large one may be. The tutor's attachments and
// the scanned pages read by OCR both check with these.
const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"];
/** Base64 of a picture shrunk to 1,600 px is well under 2 MB; this allows for a large PNG kept as it is. */
const MAX_IMAGE_BASE64 = 4_000_000;

export const imageKindOk = (mime: string): boolean => IMAGE_MIMES.includes(mime);
export const imageDataOk = (data: string): boolean => !!data && data.length <= MAX_IMAGE_BASE64 && /^[A-Za-z0-9+/]+={0,2}$/.test(data);
