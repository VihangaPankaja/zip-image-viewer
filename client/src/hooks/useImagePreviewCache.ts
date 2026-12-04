import { useCallback, useEffect, useRef, useState } from "react";
import { getImageCacheKey } from "../lib/archiveUiUtils";
import { buildFileUrl } from "../lib/fileUrl";

type ImagePreviewNode = {
  path: string;
};

type ImagePreviewCacheEntry = {
  controller: AbortController;
  objectUrl?: string;
  promise?: Promise<string>;
};

type UseImagePreviewCacheParams = {
  sessionId: string;
  selectedNode: ImagePreviewNode | null;
  selectedKind: string;
  previewQuality: string;
  selectedImagePreviewUrl: string;
};

function clearPreviewCache(cache: Map<string, ImagePreviewCacheEntry>): void {
  cache.forEach((entry) => {
    entry.controller.abort();
    if (entry.objectUrl) {
      URL.revokeObjectURL(entry.objectUrl);
    }
  });
  cache.clear();
}

async function requestImagePreview(
  cache: Map<string, ImagePreviewCacheEntry>,
  cacheKey: string,
  requestUrl: string,
  entry: ImagePreviewCacheEntry,
): Promise<string> {
  try {
    const response = await fetch(requestUrl, { signal: entry.controller.signal });
    if (!response.ok) {
      throw new Error("Could not load image preview.");
    }
    const blob = await response.blob();
    // A cleared session must not be repopulated by an older in-flight request.
    if (cache.get(cacheKey) !== entry) return "";
    const objectUrl = URL.createObjectURL(blob);
    entry.objectUrl = objectUrl;
    return objectUrl;
  } catch (error) {
    if (cache.get(cacheKey) === entry) cache.delete(cacheKey);
    throw error;
  }
}

function useImageCache(sessionId: string) {
  const imagePreviewCacheRef = useRef<Map<string, ImagePreviewCacheEntry>>(new Map());

  const clearImagePreviewCache = useCallback(() => {
    clearPreviewCache(imagePreviewCacheRef.current);
  }, []);

  const loadImagePreview = useCallback(
    async (imagePath: string, quality: string) => {
      if (!sessionId || !imagePath) {
        return "";
      }

      const cacheKey = getImageCacheKey(sessionId, imagePath, quality);
      const cache = imagePreviewCacheRef.current;
      const existing = cache.get(cacheKey);
      const cached = existing?.objectUrl ?? existing?.promise;
      if (existing && cached) {
        cache.delete(cacheKey);
        cache.set(cacheKey, existing);
        return cached;
      }
      if (cache.size >= 12) {
        const oldest = cache.entries().next().value;
        if (oldest) {
          const [key, evicted] = oldest;
          cache.delete(key);
          evicted.controller.abort();
          if (evicted.objectUrl) URL.revokeObjectURL(evicted.objectUrl);
        }
      }
      const entry: ImagePreviewCacheEntry = { controller: new AbortController() };
      cache.set(cacheKey, entry);
      entry.promise = requestImagePreview(
        cache,
        cacheKey,
        buildFileUrl(sessionId, imagePath, { imagePreview: true, quality }),
        entry,
      );
      return entry.promise;
    },
    [sessionId],
  );

  useEffect(() => clearImagePreviewCache, [clearImagePreviewCache, sessionId]);
  return { clearImagePreviewCache, loadImagePreview };
}

export function useImagePreviewCache({
  sessionId,
  selectedNode,
  selectedKind,
  previewQuality,
  selectedImagePreviewUrl,
}: UseImagePreviewCacheParams) {
  const [preview, setPreview] = useState<{ source: string; url: string } | null>(null);
  const { clearImagePreviewCache, loadImagePreview } = useImageCache(sessionId);
  const resetSelectedImageSrc = useCallback(() => setPreview(null), []);

  useEffect(() => {
    if (!selectedNode || !sessionId || selectedKind !== "image") {
      resetSelectedImageSrc();
      return;
    }

    let cancelled = false;

    loadImagePreview(selectedNode.path, previewQuality)
      .then((objectUrl) => {
        if (!cancelled) {
          setPreview({ source: selectedImagePreviewUrl, url: objectUrl });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreview({ source: selectedImagePreviewUrl, url: selectedImagePreviewUrl });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    loadImagePreview,
    resetSelectedImageSrc,
    previewQuality,
    selectedImagePreviewUrl,
    selectedKind,
    selectedNode,
    sessionId,
  ]);

  return {
    selectedImageSrc: preview?.source === selectedImagePreviewUrl ? preview.url : "",
    resetSelectedImageSrc,
    clearImagePreviewCache,
    loadImagePreview,
  };
}
