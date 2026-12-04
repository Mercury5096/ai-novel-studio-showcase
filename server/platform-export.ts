import { stringify } from 'yaml';
import type { Project } from './types.ts';
export const relationships=['BL','BG','無CP','其他'] as const;
export const sourceFolders=['手動上傳／不檢查資料夾','純愛類別/BL','純愛類別/BG','18+類別/BL','18+類別/BG'] as const;
export type PlatformProfile={story_id:string;title:string;slug:string;author:string;synopsis:string;relationship:string;genre:string;tags:string[];mood:string;age_rating:string;content_warnings:string[];status:string;cover:string;publish_status:string;published_at:string;version:number;sourceFolder:string};
export type SavedPlatformProfile={profile:PlatformProfile;revision:number};
export function defaultPlatformProfile(p:Project):PlatformProfile{
 const code=p.id.replaceAll('-','');return {story_id:'moyu-'+code,title:p.title,slug:'novel-'+code,author:p.authorName,synopsis:p.synopsis,relationship:'',genre:p.genre,tags:p.tags,mood:'',age_rating:['一般向','18+'].includes(p.ageRating)?p.ageRating:'',content_warnings:['無'],status:p.status==='complete'?'complete':'serial',cover:'',publish_status:'draft',published_at:'',version:1,sourceFolder:sourceFolders[0]};
}
// Structural checks also apply to incomplete saved forms. Export additionally checks required values.
export function profileErrors(input:unknown,complete=true):string[]{
 if(!input||typeof input!=='object'||Array.isArray(input))return ['平台資料格式不正確。'];
 const p=input as PlatformProfile;const errors:string[]=[];
 for(const [key,max]of Object.entries({story_id:160,title:120,slug:160,author:80,synopsis:10000,relationship:20,genre:80,mood:80,age_rating:20,status:20,cover:2000,publish_status:20,published_at:80,sourceFolder:80})){
  const value=p[key as keyof PlatformProfile];if(typeof value!=='string'||value.length>max||value.includes('\0'))errors.push(`${key} 格式或長度不正確。`);
 }
 for(const key of ['tags','content_warnings'] as const)if(!Array.isArray(p[key])||p[key].length>50||p[key].some(v=>typeof v!=='string'||!v.trim()||v.length>200))errors.push(`${key} 必須為非空字串陣列，最多 50 項。`);
 if(errors.length)return errors;
 if(complete)for(const key of ['story_id','title','slug','synopsis','relationship','genre','mood','age_rating','status','publish_status'] as const)if(!p[key].trim())errors.push(`缺少必要欄位：${key}`);
 if(complete&&!p.tags.length)errors.push('缺少必要欄位：tags（至少一個標籤）。');
 if(p.story_id&&!/^[a-zA-Z0-9_-]+$/.test(p.story_id))errors.push('story_id 只能包含英數字、底線與連字號。');
 if(p.slug&&!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p.slug))errors.push('slug 只能包含小寫英文、數字與連字號，且不可連續或位於首尾。');
 for(const [key,values]of [['relationship',relationships],['age_rating',['一般向','18+']],['status',['complete','serial']],['publish_status',['ready','draft','published','paused']]] as const)if(p[key]&&!values.includes(p[key] as never))errors.push(`${key} 值無效。`);
 if(!sourceFolders.includes(p.sourceFolder as typeof sourceFolders[number]))errors.push('來源資料夾無效。');
 if(!Number.isSafeInteger(p.version)||p.version<1)errors.push('version 必須是從 1 開始的正整數。');
 if(p.published_at&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(p.published_at)||!Number.isFinite(Date.parse(p.published_at))))errors.push('published_at 請填含時區的 ISO 8601 時間，或留空交由平台設定。');
 if(p.sourceFolder!==sourceFolders[0]&&sourceFolders.includes(p.sourceFolder as typeof sourceFolders[number])){
  const relationship=p.sourceFolder.endsWith('/BL')?'BL':'BG';const rating=p.sourceFolder.startsWith('18+')?'18+':'一般向';
  if(p.relationship!==relationship||p.age_rating!==rating)errors.push(`分類衝突：${p.sourceFolder} 只接受 relationship=${relationship} 且 age_rating=${rating}。`);
 }
 return errors;
}
export function platformMarkdown(profile:PlatformProfile,body:string){
 const errors=profileErrors(profile);if(!body.trim())errors.push('正式正文不可空白。');if(errors.length)throw new Error(errors.join('\n'));
 const {sourceFolder:_,...metadata}=profile;
 // Platform owns the Han-character count; zero explicitly asks it to calculate, avoiding incompatible counters.
 return `---\n${stringify({...metadata,content_warnings:profile.content_warnings.length?profile.content_warnings:['無'],word_count:0},{lineWidth:0})}---\n${body}`;
}
