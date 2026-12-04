import { parseDocument, stringify } from 'yaml';
import type { Project } from './types.ts';
import type { Bible, ImportPreview } from './writing-types.ts';
import { countWords } from './writing-types.ts';
import { AppError } from './store.ts';
import { chapters } from './chapters.ts';

export function parseImport(input:unknown,options?:unknown):ImportPreview{
  if(options!==undefined&&(!options||typeof options!=='object'||Array.isArray(options)))throw new AppError(400,'匯入選項不正確。');
  const {format='md',chapterTitle}=options as {format?:unknown;chapterTitle?:unknown}??{};
  if(format!=='md'&&format!=='txt')throw new AppError(400,'請使用 MD 或 TXT 格式。');
  if(chapterTitle!==undefined&&(format!=='txt'||typeof chapterTitle!=='string'||!chapterTitle.trim()||chapterTitle.length>160||/[\r\n]/.test(chapterTitle)))throw new AppError(400,'請填寫單行章節名稱。');
  if(format==='md'){
    const result=parseMarkdown(input);if(!result.title)result.title=chapters(result.content).find(c=>c.level===1)?.label.replace(/^(\*\*|__)(.*)\1$/,'$2').slice(0,120)??'';
    return result;
  }
  const original=requireText(input).replace(/^\uFEFF/,'');
  const content=requireText(chapterTitle===undefined?original:`## ${(chapterTitle as string).trim()}\n\n${original}`);
  return {content,frontmatter:{},wordCount:countWords(content),title:'',warnings:chapters(original).length?[]:['未辨識到章節標題，全文完整保留；可選擇作為單一章節匯入。']};
}

export const metadataKeys = { title: 'title', slug: 'slug', genre: 'genre', tags: 'tags', mood: 'mood', status: 'status', ageRating: 'age_rating', wordCount: 'word_count', publishedAt: 'published_at', cover: 'cover', warnings: 'content_warnings', author:'author',synopsis:'synopsis',storyId:'story_id',publicationStatus:'publication_status',revision:'revision',metadataVersion:'metadata_version',language:'language',createdAt:'created_at',updatedAt:'updated_at' } as const;
export const MAX_TEXT = 1000000;
export function requireText(value: unknown): string {
  if (typeof value !== 'string' || value.length > MAX_TEXT || value.includes('\0')) throw new AppError(400, '文字格式不正確，或超過一百萬字元上限。');
  return value;
}
export function parseMarkdown(input: unknown): ImportPreview {
  const text = requireText(input).replace(/^\uFEFF/, '');
  let content = text; let frontmatter: Record<string, unknown> = {}; const warnings: string[] = [];
  if (/^---\r?\n/.test(text)) {
    const start = text.indexOf('\n') + 1;
    const end = /^---[ \t]*\r?$/gm; end.lastIndex = start;
    const match = end.exec(text);
    if (!match) throw new AppError(400, 'YAML Frontmatter 缺少結尾的 ---；原文尚未變更。');
    try {
      const doc = parseDocument(text.slice(start, match.index), { schema: 'core', uniqueKeys: true });
      if (doc.errors.length || doc.warnings.length) throw new Error('YAML');
      const value = doc.toJS({ maxAliasCount: 0 });
      if (value !== null && (typeof value !== 'object' || Array.isArray(value))) throw new Error('Mapping required');
      frontmatter = value ?? {};
      const serialized = JSON.stringify(frontmatter);
      if (serialized.length > 64000) throw new Error('Metadata too large');
      frontmatter = JSON.parse(serialized);
    } catch { throw new AppError(400, 'YAML Frontmatter 無法解析，請檢查格式（不接受重複鍵、自訂標籤或別名）。原文尚未變更。'); }
    const after = match.index + match[0].length;
    content = text.slice(after).replace(/^\r?\n/, '');
  }
  if (Object.keys(frontmatter).length) warnings.push('保留 Frontmatter 的資料值；匯出時會更新標題、類型、標籤、狀態與字數。註解與原始排版不保留。');
  return { content, frontmatter, wordCount: countWords(content), title: typeof frontmatter.title === 'string' ? frontmatter.title.slice(0, 120) : '', warnings };
}
export function exportMarkdown(project: Project, _bible: Bible, content: string, original: Record<string, unknown>): string {
  const k = metadataKeys;
  const metadata = { ...original, [k.title]: project.title, [k.slug]: original[k.slug] ?? `story-${project.id.slice(0, 8)}`, [k.genre]: project.genre, [k.tags]: project.tags,
    [k.mood]: original[k.mood] ?? [], [k.status]: project.status, [k.ageRating]: project.ageRating,
    [k.warnings]: original[k.warnings] ?? [], [k.wordCount]: countWords(content), [k.publishedAt]: original[k.publishedAt] ?? null, [k.cover]: original[k.cover] ?? null,
    [k.author]:project.authorName,[k.synopsis]:project.synopsis,[k.storyId]:project.id,[k.revision]:project.revision,[k.metadataVersion]:1,[k.language]:'zh-Hant',[k.createdAt]:project.createdAt,[k.updatedAt]:project.updatedAt,
    [k.publicationStatus]:project.publicationStatus==='ready'&&project.authorName&&project.ageRating&&project.status==='complete'&&content.trim()?'ready':'draft' };
  return `---\n${stringify(metadata, { lineWidth: 0 })}---\n${content}`;
}
