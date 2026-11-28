import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

// Saved designs keep their AI photo as a file on the phone. Each is ~1 MB, too big for
// app storage. The web test build has no file system, so photos last for the session only.
const webPhotos = new Map<string, string>();

export async function keepPhoto(designId: string, dataUri: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    webPhotos.set(designId, dataUri);
    return `web:${designId}`;
  }
  try {
    const [head, b64] = dataUri.split(',', 2);
    const ext = head.includes('jpeg') ? 'jpg' : 'png';
    const file = new File(Paths.document, `suit-${designId}-${Date.now()}.${ext}`);
    await file.write(b64, { encoding: 'base64' });
    return file.uri;
  } catch {
    return null;
  }
}

/** Turns a stored reference back into something an <Image> can show. */
export function photoSource(ref?: string | null): string | null {
  if (!ref) return null;
  if (ref.startsWith('web:')) return webPhotos.get(ref.slice(4)) ?? null;
  return ref;
}

export function dropPhoto(ref?: string | null) {
  if (!ref) return;
  if (ref.startsWith('web:')) return void webPhotos.delete(ref.slice(4));
  try {
    const f = new File(ref);
    if (f.exists) f.delete();
  } catch {}
}

/** A smaller JPEG of a saved photo, as base64, to send with a bespoke booking. */
export async function photoForUpload(ref?: string | null): Promise<string | null> {
  const src = photoSource(ref);
  if (!src) return null;
  try {
    const { manipulateAsync, SaveFormat } = await import('expo-image-manipulator');
    const out = await manipulateAsync(src, [{ resize: { height: 900 } }], { compress: 0.8, format: SaveFormat.JPEG, base64: true });
    return out.base64 ?? null;
  } catch {
    return null;
  }
}
