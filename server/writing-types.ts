export const settingLabels = {
  planning: '作者規劃', narrativePerson: '敘事人稱', style: '文風與語氣', ageRating: '成人分級',
  authorInstructions: '作者特別指令', lockedSettings: '不可擅自更動的設定',
};
export type StorySettings = Record<keyof typeof settingLabels, string>;
export const characterLabels = {
  name: '姓名', aliases: '別名', age: '年齡', background: '身分與背景', appearance: '外貌特徵', personality: '性格與習慣',
  speech: '說話方式', motivation: '人物動機', relationships: '人物關係', secrets: '已知秘密', development: '發展方向', locked: '禁止擅自更改的設定',
};
export type Character = Record<keyof typeof characterLabels, string> & { id: string };
export type WorldRule = { id: string; title: string; detail: string };
export type BibleInput = { settings: StorySettings; characters: Character[]; worldRules: WorldRule[] };
export type Bible = BibleInput & { revision: number; updatedAt: string };
export type Manuscript = { content: string; wordCount: number; revision: number; updatedAt: string };
export type AdoptionReceipt={candidateId:string;requestId:string;baseRevision:number;revision:number;from:number;to:number;insertedText:string;manuscriptHash:string;beforeVersionId:string;afterVersionId:string};
export type AdoptedManuscript=Manuscript&{adoption:AdoptionReceipt};
export type Version = { id: string; source: string; label: string; wordCount: number; createdAt: string };
export type VersionDetail = Version & { content: string };
export type Writing = { manuscript: Manuscript; bible: Bible };
export type ImportTarget = { id: string; title: string; revision: number };
export type ImportOptions={format?:'md'|'txt';chapterTitle?:string};
export type ImportPreview = { content: string; frontmatter: Record<string, unknown>; wordCount: number; title: string; warnings: string[]; existingProject?: ImportTarget };
export function emptyBible(): BibleInput {
  return { settings: Object.fromEntries(Object.keys(settingLabels).map(k => [k, ''])) as StorySettings, characters: [], worldRules: [] };
}
// Each Han / kana / Hangul character counts once; remaining letter/number groups count as words.
export function countWords(markdown: string): number {
  let text = markdown.replace(/^\s{0,3}(?:`{3,}|~{3,}).*$/gm, '').replace(/^\s*\d+[.)]\s+/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '').replace(/https?:\/\/\S+/g, '');
  let count = 0;
  text = text.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, () => { count++; return ' '; });
  return count + (text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)?.length ?? 0);
}
