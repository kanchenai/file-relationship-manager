export type FileKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'presentation'
  | 'archive'
  | 'code'
  | 'text'
  | 'other';

/** Extensions the Rust side can decode for thumbnails. */
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg']);

const KIND_BY_EXTENSION: Record<string, FileKind> = {
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  ico: 'image',
  svg: 'image',
  mp4: 'video',
  mov: 'video',
  m4v: 'video',
  avi: 'video',
  mkv: 'video',
  webm: 'video',
  wmv: 'video',
  flv: 'video',
  mp3: 'audio',
  wav: 'audio',
  flac: 'audio',
  aac: 'audio',
  ogg: 'audio',
  m4a: 'audio',
  pdf: 'pdf',
  doc: 'document',
  docx: 'document',
  odt: 'document',
  rtf: 'document',
  xls: 'spreadsheet',
  xlsx: 'spreadsheet',
  csv: 'spreadsheet',
  ods: 'spreadsheet',
  ppt: 'presentation',
  pptx: 'presentation',
  odp: 'presentation',
  zip: 'archive',
  rar: 'archive',
  '7z': 'archive',
  tar: 'archive',
  gz: 'archive',
  bz2: 'archive',
  xz: 'archive',
  ts: 'code',
  tsx: 'code',
  js: 'code',
  jsx: 'code',
  mjs: 'code',
  cjs: 'code',
  json: 'code',
  jsonc: 'code',
  css: 'code',
  scss: 'code',
  less: 'code',
  html: 'code',
  htm: 'code',
  xml: 'code',
  yaml: 'code',
  yml: 'code',
  toml: 'code',
  rs: 'code',
  go: 'code',
  py: 'code',
  java: 'code',
  kt: 'code',
  swift: 'code',
  c: 'code',
  h: 'code',
  cpp: 'code',
  hpp: 'code',
  cs: 'code',
  rb: 'code',
  php: 'code',
  sh: 'code',
  ps1: 'code',
  sql: 'code',
  vue: 'code',
  svelte: 'code',
  txt: 'text',
  text: 'text',
  md: 'text',
  markdown: 'text',
  log: 'text',
};

export function fileKindFromExtension(extension: string): FileKind {
  return KIND_BY_EXTENSION[extension.toLowerCase()] ?? 'other';
}

export function isImageExtension(extension: string): boolean {
  return IMAGE_EXTENSIONS.has(extension.toLowerCase());
}

/** Extensions the right-side preview can render as UTF-8 text. */
export function isTextPreviewExtension(extension: string): boolean {
  const normalized = extension.toLowerCase();
  const kind = fileKindFromExtension(normalized);
  return kind === 'text' || kind === 'code' || normalized === 'csv';
}

const TEXT_NODE_EXTENSIONS = new Set(['txt', 'text']);

/** Plain text files that become content text nodes when dragged onto the canvas. */
export function isTextFileExtension(extension: string): boolean {
  return TEXT_NODE_EXTENSIONS.has(extension.toLowerCase());
}
