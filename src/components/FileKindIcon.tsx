import {
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Presentation,
} from 'lucide-react';
import { fileKindFromExtension } from '../lib/fileKind';

export function FileKindIcon({ extension, size = 18 }: { extension: string; size?: number }) {
  switch (fileKindFromExtension(extension)) {
    case 'image':
      return <FileImage size={size} />;
    case 'video':
      return <FileVideo size={size} />;
    case 'audio':
      return <FileAudio size={size} />;
    case 'pdf':
    case 'document':
      return <FileText size={size} />;
    case 'spreadsheet':
      return <FileSpreadsheet size={size} />;
    case 'presentation':
      return <Presentation size={size} />;
    case 'archive':
      return <FileArchive size={size} />;
    case 'code':
      return <FileCode size={size} />;
    case 'text':
      return <FileText size={size} />;
    default:
      return <File size={size} />;
  }
}
