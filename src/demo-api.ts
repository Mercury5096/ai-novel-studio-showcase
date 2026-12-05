import type { Project, ProjectInput } from '../server/types.ts';
import { emptyBible, countWords } from '../server/writing-types.ts';
import type { Writing, VersionDetail } from '../server/writing-types.ts';
import type { AIRequest, AIInput } from '../server/ai-types.ts';
import { unknownUsage, isDiscussion } from '../server/ai-types.ts';
import { continuationText, chapterReplacement } from '../server/chapters.ts';
import { parseImport, exportMarkdown } from '../server/markdown.ts';
import { defaultPlatformProfile, profileErrors } from '../server/platform-export.ts';
import type { SavedPlatformProfile } from '../server/platform-export.ts';

type Book={project:Project;writing:Writing;versions:VersionDetail[];requests:AIRequest[];profile:SavedPlatformProfile};
type State={schema:1;books:Book[]};
const KEY='novel-showcase-v1';
const now=()=>new Date().toISOString();
const clone=<T,>(v:T):T=>structuredClone(v);
function book(input:ProjectInput,content=''):Book{
 const time=now();const project:Project={...input,id:crypto.randomUUID(),wordCount:countWords(content),revision:1,createdAt:time,updatedAt:time};
 return {project,writing:{manuscript:{content,wordCount:project.wordCount,revision:1,updatedAt:time},bible:{...emptyBible(),revision:1,updatedAt:time}},versions:[],requests:[],profile:{profile:defaultPlatformProfile(project),revision:0}};
}
function seed():State{
 const make=(title:string,genre:string,status:Project['status'],synopsis:string,body:string)=>book({title,genre,status,synopsis,tags:[genre,'虛構示範'],targetWords:20000,authorName:'示範作者',ageRating:'一般向',publicationStatus:'draft'},body);
 const first=make('雨停之前的書店','療癒日常','writing','一間只在雨天營業的書店，替迷路的人保存尚未說出口的故事。','## 第一章 雨中的門牌\n\n林澄在轉角停下腳步。雨水沿著舊招牌落下，「拾頁書店」四個字在暮色裡泛著暖光。\n\n她推開木門，門上的銅鈴輕響。櫃檯後的年輕人抬起頭，像是早已知道她會來。\n\n「要找哪一本書？」他問。\n\n「我只是想避雨。」\n\n他笑了，把一杯熱茶推到空位前。「那就慢慢等。故事和雨一樣，都有自己的時間。」\n\n## 第二章 未寄出的明信片\n\n隔天，林澄在借來的書裡找到一張沒有地址的明信片。上面只寫著：如果你願意，下一個晴天，我們再見。');
 first.writing.bible.settings={...first.writing.bible.settings,planning:'以雨天書店為起點，描寫兩位主角逐漸理解彼此。先建立日常，再揭露明信片的來歷。',narrativePerson:'第三人稱，限知視角',style:'溫柔、節制；以具體動作表現情緒。',lockedSettings:'書店只在雨天開門。'};
 first.writing.bible.characters=[{id:crypto.randomUUID(),name:'林澄',aliases:'',age:'27',background:'回到家鄉整理祖母留下的房子',appearance:'總是帶著一把舊傘',personality:'細心，習慣把話留在心裡',speech:'簡短、直接',motivation:'找回寫作的勇氣',relationships:'與書店店主初次相識',secrets:'',development:'學會向人求助',locked:'不輕易傾訴私人經歷'}];
 first.versions=[{id:crypto.randomUUID(),source:'manual',label:'示範：開場初稿',wordCount:first.project.wordCount,createdAt:now(),content:first.writing.manuscript.content}];
 return {schema:1,books:[first,make('星海郵差','奇幻冒險','planning','年輕郵差駕著小船穿越星海，把無法投遞的信送回故事的起點。','## 第一章 第一封信\n\n港口最後一盞燈熄滅時，星海開始漲潮。阿禾抱著那封沒有郵票的信，第一次登上了自己的船。'),make('巷口的四季食堂','生活短篇','complete','四道家常菜，四位過客，記下一條老街在四季裡的溫度。','## 第一章 春筍\n\n食堂的第一位客人總在六點到。他不說話，只點一碗粥，坐在能看見巷口的位置。\n\n春天來的那天，老闆娘多放了一碟筍。「等人也要吃飽。」她說。\n\n客人終於笑了。窗外的樹，在一夜之間長出了新葉。')]};
}
function read():State{const raw=localStorage.getItem(KEY);if(!raw)return seed();try{const s=JSON.parse(raw);if(s.schema===1&&Array.isArray(s.books))return s;}catch{}throw Error('展示資料無法讀取，請使用「還原示範」；不會自動覆蓋你的修改。');}
function revision(actual:number,expected:number){if(actual!==expected)throw Error('資料已在另一個視窗更新，請重新開啟作品後再試。');}
function snapshot(b:Book,label:string){const m=b.writing.manuscript;const v={id:crypto.randomUUID(),source:'manual',label,wordCount:m.wordCount,createdAt:now(),content:m.content};b.versions.unshift(v);return v;}
function manuscript(b:Book,content:string){if(typeof content!=='string'||content.length>1000000)throw Error('正文格式或長度不正確。');b.writing.manuscript={content,revision:b.writing.manuscript.revision+1,wordCount:countWords(content),updatedAt:now()};b.project={...b.project,wordCount:countWords(content),updatedAt:now(),publicationStatus:'draft'};return b.writing.manuscript;}
function validateProject(p:ProjectInput){if(typeof p.title!=='string'||!p.title.trim()||p.title.length>120||!Number.isInteger(p.targetWords)||p.targetWords<1||p.targetWords>1000000||!Array.isArray(p.tags))throw Error('請填寫有效的作品名稱及目標字數。');}

// All requests are handled in this browser. This module never performs network I/O.
export function demoApi(path:string,method:string,input:unknown):unknown{
 const state=read();const u=new URL(path,'https://demo.invalid');const p=u.pathname;const v=input as any;
 const finish=(result:unknown)=>{try{localStorage.setItem(KEY,JSON.stringify(state));}catch{throw Error('瀏覽器儲存空間不足或不可用；請先下載草稿，修改尚未儲存。');}return clone(result);};
 if(p==='/api/ai/config')return {mode:'mock',configured:true,defaultModel:'showcase-script',provider:'展示模式'};
 if(p==='/api/ai/models')return {models:[{id:'showcase-script',name:'固定示範回應（非 AI 生成）',outputTokenLimit:8192}]};
 if(p.startsWith('/api/drive/'))throw Error('公開展示版未連接 Google Drive，請使用 Markdown 下載。');
 if(p==='/api/markdown/preview'){const preview=parseImport(v.text,v.options);const found=state.books.find(b=>b.project.id===preview.frontmatter.story_id);if(found)preview.existingProject={id:found.project.id,title:found.project.title,revision:found.writing.manuscript.revision};return clone(preview);}
 if(p==='/api/projects/import'){const parsed=parseImport(v.text,v.options);const b=book({title:v.title?.trim()||parsed.title||'匯入的示範作品',genre:'',tags:[],status:'planning',targetWords:20000,synopsis:'',authorName:'',ageRating:'',publicationStatus:'draft'},parsed.content);state.books.unshift(b);return finish({project:b.project});}
 if(p==='/api/projects'){
  if(method==='GET')return finish({projects:state.books.map(b=>b.project).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))});
  if(method==='POST'){validateProject(v);const b=book(v);state.books.unshift(b);return finish({project:b.project});}
 }
 const match=p.match(/^\/api\/projects\/([^/]+)(?:\/(.*))?$/);if(!match)throw Error('展示版不提供此操作。');
 const b=state.books.find(b=>b.project.id===match[1]);if(!b)throw Error('找不到這部示範作品，請返回總覽。');const action=match[2]||'';
 if(!action){if(method==='GET')return clone({project:b.project});revision(b.project.revision,v.revision);if(method==='DELETE'){state.books=state.books.filter(x=>x!==b);return finish({ok:true});}validateProject(v);b.project={...b.project,...v,id:b.project.id,revision:b.project.revision+1,updatedAt:now()};return finish({project:b.project});}
 if(action==='writing')return clone(b.writing);
 if(action==='manuscript'){revision(b.writing.manuscript.revision,v.revision);return finish({manuscript:manuscript(b,v.content)});}
 if(action==='bible'){revision(b.writing.bible.revision,v.revision);b.writing.bible={settings:v.settings,characters:v.characters,worldRules:v.worldRules,revision:v.revision+1,updatedAt:now()};return finish({bible:b.writing.bible});}
 if(action==='platform-profile'){if(method==='GET')return clone(b.profile);revision(b.profile.revision,v.revision);const errors=profileErrors(v.profile,false);if(errors.length)throw Error(errors.join('\n'));b.profile={profile:v.profile,revision:b.profile.revision+1};return finish(b.profile);}
 if(action==='export'){const m=b.writing.manuscript;return {markdown:exportMarkdown(b.project,b.writing.bible,m.content,{}),content:m.content,revision:m.revision};}
 if(action==='import'){revision(b.writing.manuscript.revision,v.revision);const parsed=parseImport(v.text,v.options);snapshot(b,'匯入前');return finish({manuscript:manuscript(b,parsed.content)});}
 if(action==='versions'){if(method==='GET')return clone({versions:b.versions});revision(b.writing.manuscript.revision,v.revision);return finish({version:snapshot(b,v.label||'手動快照')});}
 const vm=action.match(/^versions\/([^/]+)(\/restore)?$/);if(vm){const version=b.versions.find(x=>x.id===vm[1]);if(!version)throw Error('找不到此版本。');if(!vm[2])return clone({version});revision(b.writing.manuscript.revision,v.revision);snapshot(b,'還原前');return finish({manuscript:manuscript(b,version.content)});}
 if(action==='ai/requests'){
  if(method==='GET')return clone({requests:u.searchParams.has('before')?[]:b.requests});
  const a=v as AIInput;revision(b.writing.manuscript.revision,a.revision);if(!a.prompt?.trim())throw Error('請輸入作者指令。');if(a.from<0||a.to<a.from||a.to>b.writing.manuscript.content.length)throw Error('選取範圍已變更。');
  const prior=b.requests.find(r=>r.id===a.id);if(prior)return clone({request:prior});
  if(a.sourceCandidateId){const source=b.requests.find(r=>r.candidate?.id===a.sourceCandidateId)?.candidate;if(source){source.status='superseded';}}
  const customResponse = typeof v._byokResponse === 'string' ? v._byokResponse : null;
  const customUsage = v._byokUsage ?? unknownUsage;
  const customContext = v._byokContext ?? {manuscriptStart:0,manuscriptEnd:b.writing.manuscript.content.length,manuscriptTotal:b.writing.manuscript.content.length,warnings:['固定展示回應，不使用指令生成，不連接任何 AI。'],recentMessages:0,characters:b.writing.bible.characters.length,bibleRevision:b.writing.bible.revision};
  const response=customResponse ?? (isDiscussion(a.operation)?'【固定示範分析，非 AI 生成】\n\n可以先讓主角做一個小小的選擇，再用環境細節呼應情緒。這段文字只用來展示討論區，不會依指令進行真正分析。':'雨聲漸漸小了。她把那張明信片放回書頁，忽然明白，有些答案不必急著找到。\n\n「明天還會開門嗎？」她問。\n\n他望向窗外，輕輕點頭。「只要你還想聽故事。」');
  const request:AIRequest={...a,projectId:b.project.id,status:'completed',response,error:'',usage:{...customUsage},context:customContext,isMock:!customResponse,createdAt:now(),finishedAt:now(),originalText:b.writing.manuscript.content.slice(a.from,a.to),candidate:isDiscussion(a.operation)?null:{id:crypto.randomUUID(),requestId:a.id,content:response,status:'pending',acceptedContent:null,editedContent:response,editRevision:1,supersededBy:null}};
  b.requests.unshift(request);return finish({request});
 }
 const am=action.match(/^ai\/(requests|candidates)\/([^/]+)(?:\/(draft|accept|reject|cancel))?$/);if(am){const r=b.requests.find(r=>am[1]==='requests'?r.id===am[2]:r.candidate?.id===am[2]);if(!r)throw Error('找不到此示範紀錄。');const c=r.candidate;
  if(am[1]==='requests')return clone({request:r});if(!c)throw Error('此回應沒有候選正文。');if(c.status!=='pending')throw Error('此候選已處理，請勿重複採納。');
  if(am[3]==='reject'){c.status='rejected';return finish({ok:true});}
  if(am[3]==='draft'){revision(c.editRevision,v.revision);c.editedContent=v.text;c.editRevision++;return finish({candidate:c});}
  if(am[3]==='accept'){revision(b.writing.manuscript.revision,v.revision);revision(r.revision,v.revision);revision(b.writing.bible.revision,r.context.bibleRevision);revision(c.editRevision,v.candidateRevision);const original=b.writing.manuscript.content;const insertion=r.operation==='continue'?continuationText(original,r.from,v.text,r.continuationMode,r.chapterTitle):r.operation==='chapter'?chapterReplacement(original,r.chapterAt!,r.from,r.to,v.text):v.text;const before=snapshot(b,'採納前');const m=manuscript(b,original.slice(0,r.from)+insertion+original.slice(r.to));c.status='accepted';c.acceptedContent=insertion;const after=snapshot(b,'採納後');return finish({manuscript:{...m,adoption:{candidateId:c.id,requestId:r.id,baseRevision:v.revision,revision:m.revision,from:r.from,to:r.from+insertion.length,insertedText:insertion,manuscriptHash:'browser-demo',beforeVersionId:before.id,afterVersionId:after.id}}});}
 }
 throw Error('公開展示版未提供此操作。');
}
