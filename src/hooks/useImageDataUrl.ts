import { invoke } from '@tauri-apps/api/core';
import { useEffect, useState } from 'react';

const cache = new Map<string, string>();

interface ImageDataState {
  key: string;
  src: string | null;
  error: string | null;
}

export function useImageDataUrl(
  path: string,
  size: number,
  enabled: boolean,
): { src: string | null; error: string | null } {
  const key = `${path}::${size}`;
  const [state, setState] = useState<ImageDataState>(() => ({
    key,
    src: enabled ? cache.get(key) ?? null : null,
    error: null,
  }));

  useEffect(() => {
    if (!enabled) {
      setState({ key, src: null, error: null });
      return;
    }
    const cached = cache.get(key);
    if (cached) {
      setState({ key, src: cached, error: null });
      return;
    }
    let cancelled = false;
    setState({ key, src: null, error: null });
    invoke<string>('image_data_url', { path, size })
      .then((dataUrl) => {
        cache.set(key, dataUrl);
        if (!cancelled) setState({ key, src: dataUrl, error: null });
      })
      .catch((reason: unknown) => {
        if (!cancelled) setState({ key, src: null, error: String(reason) });
      });
    return () => {
      cancelled = true;
    };
  }, [key, path, size, enabled]);

  const current =
    state.key === key
      ? state
      : {
          key,
          src: enabled ? cache.get(key) ?? null : null,
          error: null,
        };
  return {
    src: enabled ? current.src : null,
    error: enabled ? current.error : null,
  };
}
