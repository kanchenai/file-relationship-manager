import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';

const cache = new Map<string, string>();

export function useImageDataUrl(
  path: string,
  size: number,
  enabled: boolean,
): { src: string | null; error: string | null } {
  const key = `${path}::${size}`;
  const [src, setSrc] = useState<string | null>(() => (enabled ? cache.get(key) ?? null : null));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) {
      setSrc(null);
      setError(null);
      return;
    }
    const cached = cache.get(key);
    if (cached) {
      setSrc(cached);
      setError(null);
      return;
    }
    let cancelled = false;
    setError(null);
    invoke<string>('image_data_url', { path, size })
      .then((dataUrl) => {
        cache.set(key, dataUrl);
        if (!cancelled) setSrc(dataUrl);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(String(reason));
      });
    return () => {
      cancelled = true;
    };
  }, [key, path, size, enabled]);

  return { src, error };
}
