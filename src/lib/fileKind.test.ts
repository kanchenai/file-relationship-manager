import { describe, expect, it } from 'vitest';
import { fileKindFromExtension, isImageExtension } from './fileKind';

describe('fileKind', () => {
  it('classifies known extensions', () => {
    expect(fileKindFromExtension('png')).toBe('image');
    expect(fileKindFromExtension('SVG')).toBe('image');
    expect(fileKindFromExtension('mp4')).toBe('video');
    expect(fileKindFromExtension('pdf')).toBe('pdf');
    expect(fileKindFromExtension('xlsx')).toBe('spreadsheet');
    expect(fileKindFromExtension('tsx')).toBe('code');
    expect(fileKindFromExtension('md')).toBe('text');
    expect(fileKindFromExtension('bin')).toBe('other');
    expect(fileKindFromExtension('')).toBe('other');
  });

  it('only treats decodable image extensions as images', () => {
    expect(isImageExtension('jpg')).toBe(true);
    expect(isImageExtension('svg')).toBe(true);
    expect(isImageExtension('avif')).toBe(false);
    expect(isImageExtension('txt')).toBe(false);
  });
});
