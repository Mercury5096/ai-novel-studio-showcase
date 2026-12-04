import type {PlatformProfile} from '../server/platform-export.ts';
import {relationships,sourceFolders} from '../server/platform-export.ts';
export function PlatformFields({profile,onChange}:{profile:PlatformProfile;onChange:(p:PlatformProfile)=>void}){
 function set<K extends keyof PlatformProfile>(key:K,value:PlatformProfile[K]){onChange({...profile,[key]:value});}
 const text=(key:keyof PlatformProfile,label:string,area=false)=><label className="field" key={key}>{label}{area?<textarea rows={3} value={profile[key] as string} onChange={e=>set(key,e.target.value)}/>:<input value={profile[key] as string} onChange={e=>set(key,e.target.value)}/>}</label>;
 const select=(key:keyof PlatformProfile,label:string,values:readonly string[])=><label className="field" key={key}>{label}<select value={profile[key] as string} onChange={e=>set(key,e.target.value)}><option value="">請選擇</option>{values.map(v=><option key={v} value={v}>{key==='sourceFolder'?({'純愛類別/BL':'BL／一般向','純愛類別/BG':'BG／一般向','18+類別/BL':'BL／18+','18+類別/BG':'BG／18+'}[v]??v):v}</option>)}</select></label>;
 return <div className="platform-fields">
 <p className="hint">平台資料與工作室作品設定分開保存。識別碼首次自動產生，可自行修改；再次上傳相同 story_id 會更新平台原作品。slug 的全站唯一性仍由平台確認。</p>
 <div className="form-row">{text('story_id','平台作品識別碼 story_id')}{text('slug','平台網址代稱 slug')}</div>
 <div className="form-row">{text('title','平台作品標題')}{text('author','平台作者筆名')}</div>
 {text('synopsis','平台作品簡介 synopsis',true)}
 <div className="form-row">{select('relationship','平台配對 relationship',relationships)}{select('age_rating','平台分級 age_rating',['一般向','18+'])}</div>
 <div className="form-row">{text('genre','平台題材 genre')}{text('mood','平台氛圍 mood')}</div>
 <label className="field">平台標籤 tags（每行一項）<textarea rows={3} value={profile.tags.join('\n')} onChange={e=>set('tags',e.target.value.split('\n'))}/></label>
 <label className="field">內容提醒 content_warnings（每行一項，無特殊提醒填「無」）<textarea rows={2} value={profile.content_warnings.join('\n')} onChange={e=>set('content_warnings',e.target.value.split('\n'))}/></label>
 <div className="form-row">{select('status','平台完結狀態 status',['complete','serial'])}{select('publish_status','平台發布狀態 publish_status',['draft','ready','published','paused'])}</div>
 {profile.publish_status==='ready'&&<p className="context-warning">ready 允許平台發布：手動上傳後由管理員確認；若放入自動排程資料夾，平台可能在排程時自動公開。</p>}
 <div className="form-row"><label className="field">平台內容修訂版本 version<input type="number" min={1} step={1} value={profile.version} onChange={e=>set('version',Number(e.target.value))}/></label>{text('published_at','發布時間 published_at（可留空）')}</div>
 <p className="hint">版本由作者維護：首次輸出填 1，修訂後自行增加，重複下載不會自動加版。發布時間留空由平台設定；若填寫，請用含時區的 ISO 時間。word_count 固定輸出 0，交由平台依其規則重算。</p>
 {text('cover','封面 cover（可留空）')}
 {select('sourceFolder','來源資料夾交叉檢查',sourceFolders)}
 <p className="hint">此選項僅檢查配對與分級，不移動檔案或上傳至 Google Drive。</p>
 </div>;
}
