import {DriveExport} from './DriveExport.tsx';
import {api} from './api.ts';
import {PlatformFields} from './PlatformFields.tsx';
import {platformMarkdown,profileErrors} from '../server/platform-export.ts';
import type {SavedPlatformProfile} from '../server/platform-export.ts';
import { useEffect, useMemo, useState } from 'react';
import { downloadText } from './api.ts';
import { Modal, MarkdownPreview } from './components.tsx';
import { defaultFormatOptions, formatForExport } from '../server/export-format.ts';
import type { FormatOptions } from '../server/export-format.ts';
type PickerWindow=Window&{showSaveFilePicker?:(options:{suggestedName:string;id:string;types:{description:string;accept:Record<string,string[]>}[]})=>Promise<FileSystemFileHandle>};
export function ExportDialog({projectId,manuscriptRevision,title,markdown,content,onClose}:{manuscriptRevision:number;projectId:string;title:string;markdown:string;content:string;onClose:()=>void}) {
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');const [error,setError]=useState('');
  const [mode,setMode]=useState<'studio'|'platform'|'moyu'>('studio');
  const [saved,setSaved]=useState<SavedPlatformProfile|null>(null);const [loadingProfile,setLoadingProfile]=useState(false);
  useEffect(()=>{if(mode!=='moyu'||saved)return;let alive=true;setLoadingProfile(true);api<SavedPlatformProfile>(`/api/projects/${projectId}/platform-profile`).then(data=>{if(alive)setSaved(data);}).catch(e=>{if(alive)setError(e.message);}).finally(()=>{if(alive)setLoadingProfile(false);});return ()=>{alive=false;};},[mode,projectId]);
  const [format,setFormat]=useState(true);const [options,setOptions]=useState<FormatOptions>(defaultFormatOptions);
  const result=useMemo(()=>formatForExport(content,options),[content,options]);
  const body=mode!=='studio'&&format?result.text:content;
  const validation=mode==='moyu'?(saved?[...profileErrors(saved.profile),...(!body.trim()?['正式正文不可空白。']:[])]:['正在載入平台資料。']):[];
  const output=mode==='studio'?markdown:mode==='moyu'?(saved&&!validation.length?platformMarkdown(saved.profile,body):''):body;
  async function persistProfile(){if(mode!=='moyu'||!saved)return 0;const data=await api<SavedPlatformProfile>(`/api/projects/${projectId}/platform-profile`,'PUT',saved);setSaved(data);return data.revision;}
  async function saveProfileOnly(){setBusy(true);setError('');setMessage('');try{await persistProfile();setMessage('平台資料已儲存，正式正文未變更。');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function download(){if(busy||validation.length)return;setBusy(true);setError('');try{await persistProfile();downloadText(filename,output);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  const filename=`${title.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-')}${mode==='moyu'?'-平台正式稿':mode==='platform'?'-平台正文':''}.md`;
  const picker=(window as PickerWindow).showSaveFilePicker;
  async function saveToFolder(){
    if(!picker||busy||validation.length)return;setBusy(true);setError('');setMessage('');
    try{
      const handle=await picker.call(window,{id:'novel-studio-export',suggestedName:filename,types:[{description:'Markdown 小說',accept:{'text/markdown':['.md']}}]});
      await persistProfile();
      const writable=await handle.createWritable();
      try{await writable.write(output);await writable.close();}catch(e){try{await writable.abort();}catch{}throw e;}
      setMessage('已儲存檔案。若選擇雲端同步資料夾，請以同步程式的完成狀態為準。');
    }catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError((e as Error).message||'無法儲存至指定位置，請確認權限，或使用一般下載。');}
    finally{setBusy(false);}
  }
  function switchMode(next:'studio'|'platform'|'moyu'){setMode(next);setMessage('');setError('');}
  return <Modal wide title="匯出 Markdown 預覽" onClose={()=>{if(!busy)onClose();}}>
    <fieldset className="export-modes" disabled={busy}><legend>匯出用途</legend>
      <label><input type="radio" name="export-mode" checked={mode==='studio'} onChange={()=>switchMode('studio')}/>工作室交換 MD</label>
      <label><input type="radio" name="export-mode" checked={mode==='platform'} onChange={()=>switchMode('platform')}/>平台正文 MD</label>
      <label><input type="radio" name="export-mode" checked={mode==='moyu'} onChange={()=>switchMode('moyu')}/>自建平台 MD</label>
    </fieldset>
    {mode==='studio'?<p className="hint">保留發布筆名、分級、作品識別碼、發布狀態與原樣正式正文；方便重新匯入工作室。不含規劃、人物設定、版本與 AI 對話，因此不是完整工作室備份。</p>:<>
      {mode==='moyu'&&<fieldset disabled={busy||loadingProfile} className="platform-profile"><legend>自建平台作品資料</legend>{saved?<PlatformFields profile={saved.profile} onChange={profile=>{setSaved({...saved,profile});setMessage('');}}/>:<p role="status">{loadingProfile?'正在載入平台資料…':'平台資料未載入，請切換匯出用途後重試。'}</p>}<button className="secondary" disabled={!saved} onClick={()=>void saveProfileOnly()}>儲存平台資料</button><p className="hint">下載或另存時也會儲存這份平台資料；驗證未通過仍可先儲存未填完整的欄位。</p></fieldset>}
      <p className="hint">{mode==='moyu'?'自建平台 MD：加入獨立的平台欄位；不加入工作室內部 ID 或版本。':'通用正文 MD：不加入工作室識別碼或 YAML 欄位。保留正文原有標題；不自動補書名。特定平台若有欄位規格，仍需另行對應。'}以下操作只整理匯出副本，不改寫正式正文、不呼叫 AI。</p>
      <fieldset className="export-format-options" disabled={busy}><legend>匯出前格式整理</legend>
        <label><input type="checkbox" checked={format} onChange={e=>setFormat(e.target.checked)}/>套用格式整理（只影響匯出）</label>
        <div className="export-format-rules">
        {([['lineEndings','統一換行為 LF'],['blankLines','連續空行縮為一個空行'],['chapterHeadings','明確的第…章／回標題統一為二級標題'],['firstLineIndent','段首空兩格（兩個全形空格）']] as const).map(([key,label])=><label key={key}><input type="checkbox" disabled={!format} checked={options[key]} onChange={e=>setOptions({...options,[key]:e.target.checked})}/>{label}</label>)}
        </div>
      </fieldset>
      <p className="hint" role="status">{format?`整理統計：換行 ${result.changes.lineEndings} 處、移除多餘空行 ${result.changes.blankLines} 行、章節標題 ${result.changes.chapterHeadings} 處、段首縮排 ${result.changes.paragraphIndent} 段。`:'未套用整理，匯出原樣正文。'}不調整用字、標點或 Markdown 行末換行記號；段首縮排只處理一般正文段落，不處理標題、清單、引用及程式碼。平台若也自動縮排，請取消勾選以免重複。程式碼區塊不整理空行及標題。</p>
      {result.warnings.map(w=><p className="context-warning" key={w}>{w}</p>)}
      <details className="export-comparison"><summary>核對整理前後原文</summary><div className="export-comparison-columns"><label>整理前<textarea aria-label="整理前正文" readOnly value={content}/></label><label>匯出結果<textarea aria-label="整理後正文" readOnly value={body}/></label></div></details>
    </>}
    {mode==='moyu'&&validation.length>0&&<div className="context-warning" role="status"><strong>平台匯出尚需補齊：</strong><ul>{validation.map((v,i)=><li key={i}>{v}</li>)}</ul></div>}
    {mode==='moyu'&&<DriveExport relationship={saved?.profile.relationship??''} ageRating={saved?.profile.age_rating??''} title={saved?.profile.title??title} storyId={saved?.profile.story_id??''} projectId={projectId} manuscriptRevision={manuscriptRevision} profileRevision={saved?.revision??0} valid={validation.length===0} format={format} options={options} busy={busy} setBusy={setBusy} persistProfile={persistProfile}/>}
    <p className="hint">展示版只提供檔案下載，不連接或發布至任何雲端資料夾。</p>
    {error&&<div className="alert error" role="alert">{error}</div>}{message&&<div className="alert success" role="status">{message}</div>}
    <details><summary>{mode==='studio'?'查看完整 Markdown 與 Frontmatter':'查看完整輸出 Markdown'}</summary><pre className="raw-preview">{output}</pre></details><div className="import-body"><MarkdownPreview text={body}/></div>
    {!picker&&<p className="hint">此瀏覽器不支援指定儲存位置。可使用一般下載，或在支援檔案選擇器的 Edge／Chrome 開啟工作室。</p>}
    <div className="modal-actions"><button className="secondary" disabled={busy} onClick={onClose}>關閉</button><button className="secondary" disabled={busy||!picker||validation.length>0} onClick={()=>void saveToFolder()}>另存至指定資料夾</button><button className="primary" disabled={busy||validation.length>0} onClick={()=>void download()}>下載 Markdown</button></div></Modal>;
}
