import { describe, expect, it } from 'vitest';
import {
  fileKindFromExtension,
  isImageExtension,
  isTextFileExtension,
  isTextPreviewExtension,
} from './fileKind';

describe('fileKind', () => {
  it('classifies known extensions', () => {
    expect(fileKindFromExtension('png')).toBe('image');
    expect(fileKindFromExtension('SVG')).toBe('image');
    expect(fileKindFromExtension('mp4')).toBe('video');
    expect(fileKindFromExtension('pdf')).toBe('pdf');
    expect(fileKindFromExtension('xlsx')).toBe('spreadsheet');
    expect(fileKindFromExtension('tsx')).toBe('code');
    expect(fileKindFromExtension('md')).toBe('text');
    expect(fileKindFromExtension('text')).toBe('text');
    expect(fileKindFromExtension('bin')).toBe('other');
    expect(fileKindFromExtension('')).toBe('other');
  });

  it('only treats decodable image extensions as images', () => {
    expect(isImageExtension('jpg')).toBe(true);
    expect(isImageExtension('svg')).toBe(true);
    expect(isImageExtension('avif')).toBe(false);
    expect(isImageExtension('txt')).toBe(false);
  });

  it('identifies text-previewable extensions', () => {
    expect(isTextPreviewExtension('txt')).toBe(true);
    expect(isTextPreviewExtension('MD')).toBe(true);
    expect(isTextPreviewExtension('tsx')).toBe(true);
    expect(isTextPreviewExtension('csv')).toBe(true);
    expect(isTextPreviewExtension('pdf')).toBe(false);
    expect(isTextPreviewExtension('png')).toBe(false);
  });

  it('identifies txt/text files for drag-to-text-node conversion', () => {
    expect(isTextFileExtension('txt')).toBe(true);
    expect(isTextFileExtension('TEXT')).toBe(true);
    expect(isTextFileExtension('md')).toBe(false);
    expect(isTextFileExtension('tsx')).toBe(false);
  });
});
