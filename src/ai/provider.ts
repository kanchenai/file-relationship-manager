/**
 * AI extension point (frontend side).
 *
 * v1 has no AI features: the provider below is a stub that throws. Keep model
 * credentials and network calls in the Rust main process; this interface only
 * describes the seam the UI will call once a provider exists.
 */

export interface AiLinkSuggestion {
  sourcePath: string;
  targetPath: string;
  label: string;
}

export interface AiProvider {
  readonly name: string;
  suggestDescription(path: string): Promise<string>;
  suggestLinks(paths: string[]): Promise<AiLinkSuggestion[]>;
}

export class NoopAiProvider implements AiProvider {
  readonly name = 'noop';

  async suggestDescription(_path: string): Promise<string> {
    throw new Error('AI 尚未配置');
  }

  async suggestLinks(_paths: string[]): Promise<AiLinkSuggestion[]> {
    throw new Error('AI 尚未配置');
  }
}

export const aiProvider: AiProvider = new NoopAiProvider();
