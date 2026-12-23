import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, db, storage } from '../firebase';
import type { PhotoAnnotation } from '../types';

export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB raw input ceiling

export interface ProcessedImageResult {
  blob: Blob;
  dataUrl: string;
  thumbnailDataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  sizeBytes: number;
  width: number;
  height: number;
  checksum: string;
}

export interface UploadedMediaMetadata {
  mediaId: string;
  storagePath: string;
  downloadUrl: string;
  thumbnailDataUrl: string;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  createdAt: string;
  uploadedBy: string;
  observationId: string;
  caption: string;
  checksum: string;
}

export function validateImageFileInput(file: File): { valid: boolean; reason?: string } {
  if (!file) return { valid: false, reason: 'No file selected' };
  const mime = (file.type || '').toLowerCase();
  if (mime && !ALLOWED_IMAGE_MIME_TYPES.includes(mime as (typeof ALLOWED_IMAGE_MIME_TYPES)[number])) {
    return { valid: false, reason: `Unsupported file type: ${mime}` };
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, reason: `Image file size must be between 1B and 15MB` };
  }
  return { valid: true };
}

export function computeSimpleChecksum(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}-${input.length}`;
}

export async function processImageWithThumbnail(
  source: File | string,
  maxDim = 1600,
  quality = 0.82
): Promise<ProcessedImageResult> {
  if (typeof source !== 'string') {
    const check = validateImageFileInput(source);
    if (!check.valid) {
      throw new Error(check.reason || 'Invalid image file');
    }
  }

  return new Promise((resolve, reject) => {
    const isFile = typeof source !== 'string';
    const src = isFile ? URL.createObjectURL(source) : source;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = async () => {
      if (isFile) URL.revokeObjectURL(src);

      let width = img.naturalWidth || img.width || 800;
      let height = img.naturalHeight || img.height || 600;
      if (width > maxDim || height > maxDim) {
        if (width >= height) {
          height = Math.max(1, Math.round((height * maxDim) / width));
          width = maxDim;
        } else {
          width = Math.max(1, Math.round((width * maxDim) / height));
          height = maxDim;
        }
      }

      const mainCanvas = document.createElement('canvas');
      mainCanvas.width = width;
      mainCanvas.height = height;
      const mainCtx = mainCanvas.getContext('2d');
      if (!mainCtx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      mainCtx.imageSmoothingEnabled = true;
      mainCtx.imageSmoothingQuality = 'high';
      mainCtx.drawImage(img, 0, 0, width, height);

      // Build lightweight list thumbnail (max 280px)
      const thumbMax = 280;
      let tw = width;
      let th = height;
      if (tw > thumbMax || th > thumbMax) {
        if (tw >= th) {
          th = Math.max(1, Math.round((th * thumbMax) / tw));
          tw = thumbMax;
        } else {
          tw = Math.max(1, Math.round((tw * thumbMax) / th));
          th = thumbMax;
        }
      }
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = tw;
      thumbCanvas.height = th;
      const thumbCtx = thumbCanvas.getContext('2d');
      thumbCtx?.drawImage(mainCanvas, 0, 0, tw, th);

      let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
      let dataUrl = mainCanvas.toDataURL('image/webp', quality);
      if (!dataUrl.startsWith('data:image/webp')) {
        mimeType = 'image/jpeg';
        dataUrl = mainCanvas.toDataURL('image/jpeg', quality);
      }

      const thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);

      const blob = await new Promise<Blob>((resBlob, rejBlob) => {
        mainCanvas.toBlob(
          (b) => {
            if (b) resBlob(b);
            else rejBlob(new Error('Failed to encode image blob'));
          },
          mimeType,
          quality
        );
      });

      resolve({
        blob,
        dataUrl,
        thumbnailDataUrl,
        mimeType,
        sizeBytes: blob.size,
        width,
        height,
        checksum: computeSimpleChecksum(dataUrl),
      });
    };

    img.onerror = (err) => {
      if (isFile) URL.revokeObjectURL(src);
      reject(err);
    };
    img.src = src;
  });
}

let storageCircuitDisabledUntil = 0;
let storagePermanentlyDisabled = false;
const STORAGE_UPLOAD_TIMEOUT_MS = 8000;
const STORAGE_COOLDOWN_MS = 45000;

export async function buildThumbnailDataUrl(sourceUrl: string, maxDim = 240): Promise<string | undefined> {
  if (!sourceUrl || typeof sourceUrl !== 'string' || typeof document === 'undefined') return undefined;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width || maxDim;
        let h = img.naturalHeight || img.height || maxDim;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.max(1, Math.round((h * maxDim) / w));
            w = maxDim;
          } else {
            w = Math.max(1, Math.round((w * maxDim) / h));
            h = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(undefined);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.6));
      } catch {
        resolve(undefined);
      }
    };
    img.onerror = () => resolve(undefined);
    img.src = sourceUrl;
  });
}

export async function uploadObservationPhotoProgressive(params: {
  projectId: string;
  observationId: string;
  photo: PhotoAnnotation;
  caption: string;
  onProgress?: (percent: number) => void;
}): Promise<{
  uploaded: boolean;
  metadata?: UploadedMediaMetadata;
  updatedPhoto: PhotoAnnotation;
}> {
  const { projectId, observationId, photo, caption, onProgress } = params;
  const user = auth.currentUser;
  const sourceUrl = photo.markedUpUrl || photo.annotatedUrl || photo.originalUrl;

  if (!sourceUrl) {
    return { uploaded: false, updatedPhoto: photo };
  }

  if (
    storagePermanentlyDisabled ||
    Date.now() < storageCircuitDisabledUntil ||
    !user ||
    (typeof navigator !== 'undefined' && !navigator.onLine)
  ) {
    const thumb = photo.thumbnailUrl || (sourceUrl.startsWith('data:image/') ? await buildThumbnailDataUrl(sourceUrl) : undefined);
    return {
      uploaded: false,
      updatedPhoto: thumb && thumb !== photo.thumbnailUrl ? { ...photo, thumbnailUrl: thumb } : photo,
    };
  }

  // Generate lightweight thumbnail & metadata locally when missing
  let processed: ProcessedImageResult | null = null;
  if (sourceUrl.startsWith('data:image/')) {
    try {
      processed = await processImageWithThumbnail(sourceUrl, 1280, 0.78);
    } catch {
      processed = null;
    }
  }

  const localUpdated: PhotoAnnotation = {
    ...photo,
    thumbnailUrl: photo.thumbnailUrl || processed?.thumbnailDataUrl,
    mimeType: photo.mimeType || processed?.mimeType || 'image/jpeg',
    sizeBytes: photo.sizeBytes || processed?.sizeBytes,
    width: photo.width || processed?.width,
    height: photo.height || processed?.height,
    checksum: photo.checksum || processed?.checksum,
  };

  if (!processed) {
    return { uploaded: false, updatedPhoto: localUpdated };
  }

  const cleanProject = projectId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64) || 'gem-default';
  const cleanObs = observationId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  const cleanMediaId = photo.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80);
  const storagePath = `users/${user.uid}/projects/${cleanProject}/observations/${cleanObs}/${cleanMediaId}.webp`;

  try {
    const storageRef = ref(storage, storagePath);
    const task = uploadBytesResumable(storageRef, processed.blob, {
      contentType: processed.mimeType,
      customMetadata: {
        observationId: cleanObs,
        uploadedBy: user.uid,
        checksum: processed.checksum,
      },
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        try {
          task.cancel();
        } catch {
          // ignore cancel error
        }
        storageCircuitDisabledUntil = Date.now() + STORAGE_COOLDOWN_MS;
        reject(new Error('Storage upload timeout'));
      }, STORAGE_UPLOAD_TIMEOUT_MS);

      task.on(
        'state_changed',
        (snapshot) => {
          if (snapshot.totalBytes > 0) {
            const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
            onProgress?.(pct);
          }
        },
        (err) => {
          clearTimeout(timer);
          reject(err);
        },
        () => {
          clearTimeout(timer);
          resolve();
        }
      );
    });

    const downloadUrl = await getDownloadURL(task.snapshot.ref);
    const createdAt = new Date().toISOString();

    const metadata: UploadedMediaMetadata = {
      mediaId: cleanMediaId,
      storagePath,
      downloadUrl,
      thumbnailDataUrl: processed.thumbnailDataUrl,
      mimeType: processed.mimeType,
      sizeBytes: processed.sizeBytes,
      width: processed.width,
      height: processed.height,
      createdAt,
      uploadedBy: user.uid,
      observationId: cleanObs,
      caption: caption.slice(0, 500),
      checksum: processed.checksum,
    };

    try {
      await setDoc(doc(db, 'users', user.uid, 'mediaMetadata', cleanMediaId), {
        mediaId: metadata.mediaId,
        storagePath: metadata.storagePath,
        mimeType: metadata.mimeType,
        sizeBytes: metadata.sizeBytes,
        width: metadata.width,
        height: metadata.height,
        observationId: metadata.observationId,
        caption: metadata.caption,
        checksum: metadata.checksum,
        uploadedBy: metadata.uploadedBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal if parent user doc isn't initialized yet
    }

    const isDataUrl = (val?: string) => typeof val === 'string' && val.startsWith('data:image/');

    return {
      uploaded: true,
      metadata,
      updatedPhoto: {
        ...localUpdated,
        downloadUrl,
        storagePath,
        uploadedBy: user.uid,
        uploadProgress: 100,
        // Strip oversized base64 payloads once persisted to Cloud Storage; keep lightweight thumbnailUrl
        originalUrl: isDataUrl(localUpdated.originalUrl) ? downloadUrl : localUpdated.originalUrl,
        annotatedUrl: isDataUrl(localUpdated.annotatedUrl) ? undefined : localUpdated.annotatedUrl,
        markedUpUrl: isDataUrl(localUpdated.markedUpUrl) ? undefined : localUpdated.markedUpUrl,
      },
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (
      code === 'storage/unauthorized' ||
      code === 'storage/bucket-not-found' ||
      code === 'storage/project-not-found'
    ) {
      storagePermanentlyDisabled = true;
    } else {
      storageCircuitDisabledUntil = Date.now() + STORAGE_COOLDOWN_MS;
    }
    // Preserve local dataUrl and keep queue intact on upload/network failure
    return { uploaded: false, updatedPhoto: localUpdated };
  }
}

/**
 * [S1-04] Immediately uploads an image to Cloud Storage in the background if online & signed in,
 * freeing local storage from massive Base64 strings.
 */
export async function uploadPhotoImmediateIfOnline(params: {
  projectId: string;
  observationId: string;
  photo: PhotoAnnotation;
  caption?: string;
}): Promise<PhotoAnnotation> {
  try {
    if (!auth.currentUser || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return params.photo;
    }
    const res = await uploadObservationPhotoProgressive({
      projectId: params.projectId,
      observationId: params.observationId,
      photo: params.photo,
      caption: params.caption || params.photo.caption || '',
    });
    return res.updatedPhoto;
  } catch {
    return params.photo;
  }
}
