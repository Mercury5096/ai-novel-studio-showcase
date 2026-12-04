import { chapters as parseChapters,continuationTarget,continuationText,chapterTargets,chapterReplacement } from '../server/chapters.ts';
import type { ContinuationMode } from '../server/chapters.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { Project } from '../server/types.ts';
import { characterLabels, countWords, settingLabels } from '../server/writing-types.ts';
import type { AdoptedManuscript,Bible, BibleInput, Character, Manuscript, Version, VersionDetail, Writing } from '../server/writing-types.ts';
import { api, downloadText } from './api.ts';
import { Modal, MarkdownPreview } from './components.tsx';
import { ImportDialog } from './ImportDialog.tsx';
import { ManuscriptEditor } from './ManuscriptEditor.tsx';
import type { EditorHandle } from './ManuscriptEditor.tsx';
import { useAutosave } from './useAutosave.ts';
import { ExportDialog } from './ExportDialog.tsx';
import { AIPanel } from './AIPanel.tsx';
import { emptySelection } from '../server/ai-types.ts';
import type { AIRequest,EditorSelection,Operation } from '../server/ai-types.ts';

export type LeaveGuard = RefObject<(() => Promise<boolean>) | null>;
export function Workspace({ project, onBack, leaveGuard }: { project: Project; onBack: () => void; leaveGuard: LeaveGuard }) {
  const [writing,setWriting] = useState<Writing | null>(null); const [error,setError] = useState('');
  useEffect(() => { let alive = true; api<Writing>(`/api/projects/${project.id}/writing`).then(data => { if (alive) setWriting(data); }).catch(e => { if (alive) setError(e.message); }); return () => { alive = false; }; },[project.id]);
  if (error) return <section className="panel detail"><div className="alert error" role="alert">{error}</div><button className="secondary" onClick={onBack}>返回作品總覽</button></section>;
  if (!writing) return <section className="panel detail" role="status">正在載入正文與故事設定…</section>;
  return <LoadedWorkspace project={project} initial={writing} onBack={onBack} leaveGuard={leaveGuard}/>;
}
function LoadedWorkspace({ project, initial, onBack, leaveGuard }: { project: Project; initial: Writing; onBack: () => void; leaveGuard: LeaveGuard }) {
  const [workspaceView,setWorkspaceView]=useState<'split'|'ai'|'manuscript'>(()=>{try{const saved=localStorage.getItem('studio-workspace-view');return saved==='ai'||saved==='manuscript'?saved:'split';}catch{return 'split';}});
  useEffect(()=>{try{localStorage.setItem('studio-workspace-view',workspaceView);}catch{}},[workspaceView]);
  const base = `/api/projects/${project.id}`;
  const [tab,setTab] = useState<'planning'|'bible'|'versions'|'ai'>('planning');
  const [error,setError] = useState(''); const [notice,setNotice] = useState(''); const [busy,setBusy] = useState(false);
  const [importing,setImporting] = useState(false); const [exported,setExported] = useState<{markdown:string;content:string;revision:number} | null>(null);
  const [versions,setVersions] = useState<Version[]>([]); const [historyLoading,setHistoryLoading] = useState(false); const [viewVersion,setViewVersion] = useState<VersionDetail | null>(null);
  const [selection,setSelection] = useState<EditorSelection>(emptySelection);const selectionRef=useRef<EditorSelection>(emptySelection);const [applying,setApplying]=useState(false); const [preview,setPreview] = useState(false); const editor = useRef<EditorHandle | null>(null);
  const adoptionInFlight=useRef(false);
  const [editorEpoch,setEditorEpoch] = useState(0);
  const doc = useAutosave(initial.manuscript.content,initial.manuscript.revision,async (content,revision) => (await api<{manuscript: Manuscript}>(`${base}/manuscript`,'PUT',{content,revision})).manuscript.revision);
  const bible = useAutosave<BibleInput>({settings:initial.bible.settings,characters:initial.bible.characters,worldRules:initial.bible.worldRules},initial.bible.revision,async (value,revision) => (await api<{bible: Bible}>(`${base}/bible`,'PUT',{...value,revision})).bible.revision);
  const words = useMemo(() => countWords(doc.value),[doc.value]);
  const chapters = useMemo(() => parseChapters(doc.value),[doc.value]);
  async function flush() { await Promise.all([doc.flush(),bible.flush()]); }
  async function prepareAI(operation:Operation,mode:ContinuationMode,chapterAt?:number){
    await flush();const target=selectionRef.current;const revision=doc.revision.current;
    if(operation==='brainstorm'||operation==='continuity')return {revision,from:0,to:0};
    if(operation==='chapter'){const chapter=chapterTargets(doc.current.current).find(c=>c.at===chapterAt);if(!chapter)throw new Error('請先在左側明確選擇要替換的章節。');return {revision,from:chapter.from,to:chapter.to,chapterAt:chapter.at};}
    if(operation==='continue'){return {revision,...continuationTarget(doc.current.current,target.to,mode)};}
    if(target.from===target.to)throw new Error('請先在右側選取要修改的正文段落。');
    return {revision,from:target.from,to:target.to};
  }
  async function showInsertion(content:string,revision:number,position:number){
    doc.replace(content,revision);setPreview(false);setEditorEpoch(v=>v+1);
    for(let attempt=0;attempt<4;attempt++){
      await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
      if(editor.current?.text()===content.replace(/\r\n?/g,'\n')){editor.current.jump(position);return;}
    }
    throw new Error('正文已保存，但編輯器同步未完成。請重新進入工作台，勿再次插入。');
  }
  async function locateAI(request:AIRequest){
    const text=request.candidate?.acceptedContent;
    if(!text)throw new Error('此紀錄沒有已採納內容。');
    const at=doc.current.current.indexOf(text);
    if(at<0)throw new Error('目前正文找不到此採納內容，可能已被編輯或還原；請查閱版本歷史，不會重新插入。');
    setPreview(false);await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));editor.current?.jump(at+(text.match(/^\s*/)?.[0].length??0));
    setNotice('已定位至這份候選在正式正文中的採納內容；未修改正文。');
  }
  async function acceptAI(candidateId:string,text:string,request:AIRequest,candidateRevision:number){
    if(adoptionInFlight.current)throw new Error('正在套用及驗證，請稍候。');adoptionInFlight.current=true;setApplying(true);
    try{
      await flush();const baseRevision=doc.revision.current;const original=doc.current.current;
      if(request.revision!==baseRevision)throw new Error('正文版本已變更，候選仍保留；請重新確認，不能覆蓋最新正文。');
      const insertion=request.operation==='continue'?continuationText(original,request.from,text,request.continuationMode,request.chapterTitle):request.operation==='chapter'?chapterReplacement(original,request.chapterAt!,request.from,request.to,text):text;
      const expected=original.slice(0,request.from)+insertion+original.slice(request.to);
      let result:AdoptedManuscript|null=null;let postError:Error|null=null;
      try{result=(await api<{manuscript:AdoptedManuscript}>(`${base}/ai/candidates/${candidateId}/accept`,'POST',{text,revision:baseRevision,candidateRevision})).manuscript;}catch(e){postError=e as Error;}
      // A lost response must be resolved by reading the committed candidate and manuscript, never by inserting again.
      let stored:Writing;let verified:AIRequest;
      try{const pair=await Promise.all([api<Writing>(`${base}/writing`),api<{request:AIRequest}>(`${base}/ai/requests/${request.id}`)]);stored=pair[0];verified=pair[1].request;}catch{throw new Error('採納結果尚未完成讀回驗證，候選暫時保留。請重新載入紀錄查核，勿手動重複插入。');}
      if(verified.candidate?.id!==candidateId||verified.candidate.status!=='accepted'||verified.candidate.acceptedContent!==insertion)throw postError??new Error('採納紀錄驗證失敗，候選仍保留。');
      if(stored.manuscript.revision!==baseRevision+1||stored.manuscript.content!==expected)throw new Error('採納已記錄，但正文版本或內容與預期不符，可能已由其他視窗更新；未以舊正文覆寫，請重新進入工作台查核。');
      if(result){const proof=result.adoption;if(!proof||proof.candidateId!==candidateId||proof.requestId!==request.id||proof.baseRevision!==baseRevision||proof.revision!==stored.manuscript.revision||proof.from!==request.from||proof.to!==request.from+insertion.length||proof.insertedText!==insertion||result.content!==expected)throw new Error('採納儲存回執不一致，請重新載入紀錄查核；不會再次插入。');}
      await showInsertion(stored.manuscript.content,stored.manuscript.revision,request.from+(insertion.match(/^\s*/)?.[0].length??0));
      await loadVersions().catch(()=>{});setNotice('已採納並讀回驗證正文第 '+stored.manuscript.revision+' 版，已定位至插入段落；前後版本均已保留。');
    }finally{adoptionInFlight.current=false;setApplying(false);}
  }
  async function save() { try { await flush(); setNotice('正文與故事設定已儲存。'); setError(''); } catch(e) { setError((e as Error).message); } }
  async function leave() { if(adoptionInFlight.current)return false;try { await flush(); return true; } catch(e) { setError((e as Error).message); return false; } }
  useEffect(() => { leaveGuard.current = leave; return () => { leaveGuard.current = null; }; });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (doc.dirty() || bible.dirty()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload',warn); return () => window.removeEventListener('beforeunload',warn);
  },[doc.dirty,bible.dirty]);
  async function run(action: () => Promise<void>) {
    if (busy||adoptionInFlight.current) return; setBusy(true); setError(''); setNotice('');
    try { await action(); } catch(e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function loadVersions() { setHistoryLoading(true); try { setVersions((await api<{versions:Version[]}>(`${base}/versions`)).versions); } finally { setHistoryLoading(false); } }
  async function snapshot() {
    const label = window.prompt('快照說明（可留白）','作者手動快照'); if (label === null) return;
    await run(async () => { await flush(); await api(`${base}/versions`,'POST',{revision:doc.revision.current,label}); await loadVersions(); setNotice('已建立正文快照。'); });
  }
  async function restore(version: VersionDetail) {
    if (!window.confirm(`確定還原「${version.label}」？目前正文會先自動保留，後續歷史也不會刪除。`)) return;
    await run(async () => { await flush(); const result = await api<{manuscript:Manuscript}>(`${base}/versions/${version.id}/restore`,'POST',{revision:doc.revision.current}); doc.replace(result.manuscript.content,result.manuscript.revision); setEditorEpoch(v=>v+1); setSelection(emptySelection);selectionRef.current=emptySelection; setViewVersion(null); await loadVersions(); setNotice('已還原正文，還原前內容也已保留。'); });
  }
  function changeSetting(key: keyof BibleInput['settings'],value:string) { bible.change({...bible.value,settings:{...bible.value.settings,[key]:value}}); }
  function changeCharacter(index:number,key:keyof Character,value:string) { bible.change({...bible.value,characters:bible.value.characters.map((c,i) => i===index?{...c,[key]:value}:c)}); }
  const saveError = doc.error || bible.error;
  return <section className="workspace" data-view={workspaceView}>
    <div className="workspace-actions"><button className="text-button" disabled={busy||applying} onClick={() => { void leave().then(ok => { if(ok) onBack(); }); }}>← 返回作品總覽</button><div className="action-group"><span className="save-state" role="status">正文：{doc.status} · 設定：{bible.status}</span><button className="secondary" disabled={busy||applying} onClick={() => void save()}>立即儲存</button><button className="secondary" disabled={busy||applying} onClick={() => void run(async () => { await flush(); setImporting(true); })}>匯入正文</button><button className="primary" disabled={busy||applying} onClick={() => void run(async () => { await flush(); setExported(await api<{markdown:string;content:string;revision:number}>(`${base}/export`)); })}>匯出 Markdown</button></div></div>
    {(error || saveError) && <div className="alert error" role="alert">{error || saveError}<button onClick={() => downloadText(`${project.title}-未儲存草稿.json`,JSON.stringify({projectId:project.id,manuscript:doc.current.current,bible:bible.current.current,savedAt:new Date().toISOString()},null,2),'application/json;charset=utf-8')}>下載本機草稿</button><button onClick={() => { if (window.confirm('請先下載本機草稿。重新載入會捨棄畫面中尚未儲存的輸入，確定繼續？')) { doc.replace(initial.manuscript.content,initial.manuscript.revision); bible.replace({settings:initial.bible.settings,characters:initial.bible.characters,worldRules:initial.bible.worldRules},initial.bible.revision); window.location.reload(); } }}>重新載入</button></div>}
    {notice && <div className="alert success" role="status">{notice}<button aria-label="關閉工作台通知" onClick={() => setNotice('')}>×</button></div>}
    <div className="workspace-view-controls" role="group" aria-label="創作閱讀版面"><span>閱讀版面</span><div>{([['split','雙欄'],['ai','專注 AI'],['manuscript','專注正文']] as const).map(([view,label])=><button type="button" key={view} aria-pressed={workspaceView===view} onClick={()=>{setWorkspaceView(view);if(view==='ai')setTab('ai');}}>{label}</button>)}</div></div>
    <div className="writing-columns" inert={applying}>
      <aside className="planning-panel panel"><div className="writing-tabs" role="tablist" aria-label="故事面板">{([['planning','作者規劃'],['bible','故事設定'],['versions','版本歷史'],['ai','AI 寫作']] as const).map(([id,label]) => <button key={id} role="tab" aria-selected={tab===id} onClick={() => { setTab(id); if(id==='versions') void run(loadVersions); }}>{label}</button>)}</div>
        <div className="planning-scroll">
          {tab==='planning' && <><div className="panel-kicker">STORY NOTES</div><h2>作者規劃</h2><p className="hint">記下情節、場景、人物行動與修改方向。這些筆記獨立保存，不會進入正式正文。</p><label className="field">故事發展與創作方向<textarea aria-label="作者規劃" className="planning-text" value={bible.value.settings.planning} maxLength={20000} onChange={e => changeSetting('planning',e.target.value)} placeholder="例如：下一幕是兩人在雨後散步。保持溫柔日常，讓千君先開口，不必加入衝突。"/></label><div className="phase-note"><strong>候選採納流程展示</strong><p>在 AI 寫作頁籤試用固定示範回應，體驗候選編輯及採納；不需金鑰，也不會連接 AI。</p><button className="text-button" onClick={()=>setTab('ai')}>前往 AI 寫作 →</button></div></>}
          {tab==='bible' && <><h2>Story Bible</h2><p className="hint">全部選填。固定設定與作者規劃皆不會自動混入正文。</p><details open className="bible-section"><summary>作品設定</summary>{Object.entries(settingLabels).filter(([key]) => key!=='planning').map(([key,label]) => <label className="field" key={key}>{label}<textarea rows={key==='authorInstructions'||key==='lockedSettings'?4:2} maxLength={20000} value={bible.value.settings[key as keyof BibleInput['settings']]} onChange={e => changeSetting(key as keyof BibleInput['settings'],e.target.value)}/></label>)}</details>
            <div className="section-heading"><h3>人物設定</h3><button className="text-button" disabled={bible.value.characters.length>=200} onClick={() => bible.change({...bible.value,characters:[...bible.value.characters,{...Object.fromEntries(Object.keys(characterLabels).map(k=>[k,''])),id:crypto.randomUUID()} as Character]})}>＋ 新增人物</button></div>
            {bible.value.characters.map((character,index) => <details className="bible-section" open key={character.id}><summary>{character.name||`人物 ${index+1}`}</summary>{Object.entries(characterLabels).map(([key,label]) => <label className="field" key={key}>{label}{['name','aliases','age'].includes(key)?<input maxLength={20000} value={character[key as keyof Character]} onChange={e=>changeCharacter(index,key as keyof Character,e.target.value)}/>:<textarea rows={3} maxLength={20000} value={character[key as keyof Character]} onChange={e=>changeCharacter(index,key as keyof Character,e.target.value)}/>}</label>)}<button className="text-button danger-text" onClick={() => {if(window.confirm('確定刪除此人物設定？不會修改正文。')) bible.change({...bible.value,characters:bible.value.characters.filter(c=>c.id!==character.id)});}}>刪除此人物設定</button></details>)}
            <div className="section-heading"><h3>世界觀與時間線</h3><button className="text-button" disabled={bible.value.worldRules.length>=200} onClick={()=>bible.change({...bible.value,worldRules:[...bible.value.worldRules,{id:crypto.randomUUID(),title:'',detail:''}]})}>＋ 新增設定</button></div>
            <p className="hint">可記錄時代地點、社會文化、超自然規則、已確立時間線。</p>{bible.value.worldRules.map((rule,index)=><details className="bible-section" open key={rule.id}><summary>{rule.title||`世界觀 ${index+1}`}</summary><label className="field">設定名稱<input maxLength={20000} value={rule.title} onChange={e=>bible.change({...bible.value,worldRules:bible.value.worldRules.map((r,i)=>i===index?{...r,title:e.target.value}:r)})}/></label><label className="field">設定內容<textarea rows={5} maxLength={20000} value={rule.detail} onChange={e=>bible.change({...bible.value,worldRules:bible.value.worldRules.map((r,i)=>i===index?{...r,detail:e.target.value}:r)})}/></label><button className="text-button danger-text" onClick={()=>{if(window.confirm('確定刪除此世界觀設定？')) bible.change({...bible.value,worldRules:bible.value.worldRules.filter(r=>r.id!==rule.id)});}}>刪除此世界觀設定</button></details>)}
          </>}
          {tab==='versions' && <><div className="section-heading"><h2>正文版本</h2><button className="secondary" disabled={busy||applying} onClick={()=>void snapshot()}>建立快照</button></div><p className="hint">一般編輯只自動儲存；手動快照、匯入與還原會建立歷史版本。故事設定不包含在正文版本中。</p>{historyLoading?<p role="status">載入版本中…</p>:versions.length?versions.map(v=><button className="version-row" key={v.id} onClick={()=>void run(async()=>setViewVersion((await api<{version:VersionDetail}>(`${base}/versions/${v.id}`)).version))}><strong>{v.label}</strong><span>{new Date(v.createdAt).toLocaleString('zh-TW')} · {v.wordCount.toLocaleString('zh-TW')} 字</span></button>):<p className="hint">尚未建立版本。可先建立快照，再繼續編輯。</p>}</>}
          <div hidden={tab!=='ai'}><AIPanel projectId={project.id} selection={selection} currentRevision={doc.revision.current} bibleRevision={bible.revision.current} dirty={doc.dirty()||bible.dirty()} prepare={prepareAI} accept={acceptAI} locate={locateAI} manuscript={doc.value}/></div>
        </div>
      </aside>
      <section className="manuscript-panel panel"><div className="editor-heading"><div><span className="panel-kicker">MANUSCRIPT</span><h2>正式正文</h2></div><span className="word-total" title="漢字每字計 1，其他語言連續字母或數字計 1 詞；標點、空白、Markdown 標記不計。">{words.toLocaleString('zh-TW')} <small>/ {project.targetWords.toLocaleString('zh-TW')} 字</small></span></div>
        <div className="editor-toolbar"><div className="action-group"><button className="tool-button" disabled={preview} onClick={()=>editor.current?.undo()}>撤銷</button><button className="tool-button" disabled={preview} onClick={()=>editor.current?.redo()}>重做</button><button className="tool-button" disabled={preview} onClick={()=>editor.current?.search()}>全文搜尋</button><button className="tool-button" disabled={busy||applying} onClick={()=>void snapshot()}>建立快照</button></div><button className="tool-button" aria-pressed={preview} onClick={()=>setPreview(!preview)}>{preview?'返回編輯':'預覽正文'}</button></div>
        <div className="chapter-nav"><label>章節／場景<select aria-label="章節場景導航" value="" onChange={e=>{if(e.target.value!==''){const position=Number(e.currentTarget.value);setPreview(false); setTimeout(()=>editor.current?.jump(position),0);}}}><option value="">{chapters.length?`跳至章節（${chapters.length}）`:'用 # 標題建立章節'}</option>{chapters.map(c=><option value={c.at} key={c.at}>{c.label}</option>)}</select></label><span>Markdown · 本機自動儲存</span></div>
        <div className={preview?'editor-area hidden-editor':'editor-area'}><ManuscriptEditor key={editorEpoch} value={doc.value} onChange={doc.change} onSelection={value=>{selectionRef.current=value;setSelection(value);}} handle={editor} onSave={()=>void save()}/></div>
        {preview&&<div className="reading-area"><MarkdownPreview text={doc.value||'尚未輸入正文。'}/></div>}
        <div className="editor-footer"><span>{selection.text?`已選取 ${countWords(selection.text)} 字，可送往左側 AI 修改`:'Ctrl+S 儲存 · Ctrl+Z 撤銷 · Ctrl+F 搜尋'}</span><details><summary>字數規則</summary><p>漢字、日文假名與韓文字每字計 1；其他連續字母或數字計 1 詞。標點、空白、Markdown 標記、網址與圖片不計。</p></details></div>
      </section>
    </div>
    {importing&&<ImportDialog replace onClose={()=>setImporting(false)} onImport={async (text,_title,_target,options)=>{await flush();const result=await api<{manuscript:Manuscript}>(`${base}/import`,'POST',{text,revision:doc.revision.current,options});doc.replace(result.manuscript.content,result.manuscript.revision);setEditorEpoch(v=>v+1);setSelection(emptySelection);selectionRef.current=emptySelection;await loadVersions();setNotice('已匯入正文，匯入前快照已保留。');}}/>}
    {exported!==null&&<ExportDialog manuscriptRevision={exported.revision} projectId={project.id} title={project.title} markdown={exported.markdown} content={exported.content} onClose={()=>setExported(null)}/>}
    {viewVersion&&<Modal wide title="正文版本預覽" onClose={()=>{if(!busy)setViewVersion(null);}}><p className="hint">{viewVersion.label} · {new Date(viewVersion.createdAt).toLocaleString('zh-TW')} · {viewVersion.wordCount} 字</p><div className="import-body"><MarkdownPreview text={viewVersion.content||'（空白正文）'}/></div><div className="modal-actions"><button className="secondary" disabled={busy||applying} onClick={()=>setViewVersion(null)}>關閉</button><button className="primary" disabled={busy||applying} onClick={()=>void restore(viewVersion)}>還原此版本</button></div></Modal>}
  </section>;
}
