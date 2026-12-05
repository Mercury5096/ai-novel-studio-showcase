import { continuationTarget,insertionDescription,chapterTargets } from '../server/chapters.ts';
import { useCandidateEdit } from './useCandidateEdit.ts';
import type { ContinuationMode } from '../server/chapters.ts';
import { useEffect,useRef,useState } from 'react';
import { operationLabels,isDiscussion } from '../server/ai-types.ts';
import type { AIConfig,AIInput,AIModel,AIRequest,Candidate,EditorSelection,Operation } from '../server/ai-types.ts';
import { api } from './api.ts';
import { clearStoredApiKey, getStoredApiKey, setStoredApiKey } from './byok-gemini.ts';
import { MarkdownPreview,Modal } from './components.tsx';
type Prepared={revision:number;from:number;to:number;chapterAt?:number};
export function AIPanel({projectId,selection,currentRevision,bibleRevision,dirty,prepare,accept,locate,manuscript}:{projectId:string;selection:EditorSelection;currentRevision:number;bibleRevision:number;dirty:boolean;prepare:(operation:Operation,mode:ContinuationMode,chapterAt?:number)=>Promise<Prepared>;accept:(candidateId:string,text:string,request:AIRequest,candidateRevision:number)=>Promise<void>;locate:(request:AIRequest)=>Promise<void>;manuscript:string}){
  const base=`/api/projects/${projectId}/ai`;
  const [config,setConfig]=useState<AIConfig|null>(null);const [models,setModels]=useState<AIModel[]>([]);const [model,setModel]=useState('');
  const [apiKeyInput,setApiKeyInput]=useState(()=>getStoredApiKey());const [hasByokKey,setHasByokKey]=useState(()=>!!getStoredApiKey());
  const [prompt,setPrompt]=useState(()=>{try{return sessionStorage.getItem(`ai-prompt-${projectId}`)??'';}catch{return '';}});const [operation,setOperation]=useState<Operation>('continue');const [insertionMode,setInsertionMode]=useState<ContinuationMode>('current');const [chapterTitle,setChapterTitle]=useState('');
  const [chapterAt,setChapterAt]=useState('');const targets=chapterTargets(manuscript);
  const [temperature,setTemperature]=useState(1);const [maxOutputTokens,setMaxOutputTokens]=useState(()=>{try{const saved=Number(localStorage.getItem('ai-output-token-limit-v2'));return Number.isSafeInteger(saved)&&saved>=128&&saved<=8192?saved:8192;}catch{return 8192;}});
  useEffect(()=>{if(Number.isSafeInteger(maxOutputTokens)&&maxOutputTokens>=128&&maxOutputTokens<=8192){try{localStorage.setItem('ai-output-token-limit-v2',String(maxOutputTokens));}catch{}}},[maxOutputTokens]);
  const [requests,setRequests]=useState<AIRequest[]>([]);const [active,setActive]=useState<string|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [setup,setSetup]=useState(false);const [more,setMore]=useState(true);
  const slotKey=`ai-current-${projectId}`;
  const [current,setCurrent]=useState<string|null>(()=>{try{return localStorage.getItem(slotKey)||null;}catch{return null;}});
  const [initialized,setInitialized]=useState(false);const resultArea=useRef<HTMLDivElement>(null);const sending=useRef(false);
  function selectCurrent(id:string|null){setCurrent(id);try{localStorage.setItem(slotKey,id??'');}catch{setError('瀏覽器無法記住工作區位置；候選原稿仍保存在生成歷史。');}}
  function finishCurrent(){selectCurrent(null);setPrompt('');try{sessionStorage.removeItem(`ai-prompt-${projectId}`);}catch{}}
  useEffect(()=>{if(current)requestAnimationFrame(()=>resultArea.current?.scrollIntoView({block:'start',behavior:'smooth'}));},[current,requests.find(r=>r.id===current)?.status]);
  const pendingStart=useRef<{fingerprint:string;id:string}|null>(null);const alive=useRef(true);
  useEffect(()=>{try{sessionStorage.setItem(`ai-prompt-${projectId}`,prompt);}catch{/* Storage may be disabled by browser settings. */}},[prompt,projectId]);
  async function history(){const result=await api<{requests:AIRequest[]}>(`${base}/requests`);if(alive.current){setRequests(prev=>[...result.requests,...prev.filter(r=>r.id===current&&!result.requests.some(n=>n.id===r.id))]);setActive(result.requests.find(r=>r.status==='running')?.id??null);
    if(!initialized){let saved:string|null=null;try{saved=localStorage.getItem(slotKey);}catch{}
      const recover=result.requests.find(r=>r.status==='running'||r.candidate?.status==='pending')??result.requests.find(r=>!r.candidate);
      let unfinished:string|null=null;try{unfinished=localStorage.getItem(`ai-flight-${projectId}`);}catch{}
      const finished=result.requests.find(r=>r.id===unfinished&&r.status==='completed');
      if(finished)selectCurrent(finished.id);else if(saved===null&&recover)selectCurrent(recover.id);
      if(saved&&!result.requests.some(r=>r.id===saved)){void api<{request:AIRequest}>(`${base}/requests/${saved}`).then(({request})=>setRequests(prev=>[...prev,request])).catch(()=>{selectCurrent(null);setError('上次工作區紀錄無法載入，請查看生成歷史。');});}setInitialized(true);
    }}}
  useEffect(()=>{alive.current=true;void Promise.all([api<AIConfig>('/api/ai/config').then(value=>{if(alive.current)setConfig(value);}),history()]).catch(e=>{if(alive.current)setError(e.message);});return()=>{alive.current=false;};},[projectId]);
  useEffect(()=>{
    if(!active)return;let stopped=false;let timer:ReturnType<typeof setTimeout>;
    const poll=async()=>{try{const {request}=await api<{request:AIRequest}>(`${base}/requests/${active}`);if(stopped)return;setRequests(prev=>[request,...prev.filter(r=>r.id!==request.id)]);if(request.status!=='running'){try{localStorage.removeItem(`ai-flight-${projectId}`);}catch{}setActive(null);if(request.status==='completed')selectCurrent(request.id);return;}}catch(e){if(!stopped)setError((e as Error).message);}if(!stopped)timer=setTimeout(()=>void poll(),600);};
    void poll();return()=>{stopped=true;clearTimeout(timer);};
  },[active,base]);
  async function loadModels(){setBusy(true);setError('');try{const result=await api<{models:AIModel[]}>('/api/ai/models','POST',{});setModels(result.models);if(config?.defaultModel&&result.models.some(m=>m.id===config.defaultModel))setModel(config.defaultModel);else if(result.models.length)setModel(result.models[0].id);if(!result.models.length)setError('API 未提供可用的文字生成模型。');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function applyByokKey(){
    const trimmed=apiKeyInput.trim();
    if(!trimmed){setError('請輸入您的 Gemini API Key，或按「清除金鑰」切回展示模式。');return;}
    setStoredApiKey(trimmed);setHasByokKey(true);setBusy(true);setError('');
    try{
      const nextConfig=await api<AIConfig>('/api/ai/config');setConfig(nextConfig);
      const result=await api<{models:AIModel[]}>('/api/ai/models','POST',{});setModels(result.models);
      if(nextConfig.defaultModel&&result.models.some(m=>m.id===nextConfig.defaultModel))setModel(nextConfig.defaultModel);
      else if(result.models.length)setModel(result.models[0].id);
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function resetToMockMode(){
    clearStoredApiKey();setApiKeyInput('');setHasByokKey(false);setError('');setBusy(true);
    try{
      const nextConfig=await api<AIConfig>('/api/ai/config');setConfig(nextConfig);
      const result=await api<{models:AIModel[]}>('/api/ai/models','POST',{});setModels(result.models);
      setModel(nextConfig.defaultModel??'');
    }catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  async function send(retry?:AIRequest,source?:Candidate,action?:'revise'|'regenerate'){
    if(sending.current||busy||active)return;sending.current=true;setBusy(true);setError('');
    try{
      const op=retry?.operation??operation;const instruction=action==='revise'?prompt:retry?.prompt??prompt;
      if(action==='revise'&&!instruction.trim())throw new Error('請在作者指令填寫如何修改目前候選。');
      const prepared=source&&retry?{revision:retry.revision,from:retry.from,to:retry.to,...(retry.chapterAt!==undefined?{chapterAt:retry.chapterAt}:{})}:await prepare(op,retry?.continuationMode??insertionMode,chapterAt===''?undefined:Number(chapterAt));const values={...(source?{sourceCandidateId:source.id,sourceCandidateRevision:source.editRevision,candidateAction:action??'regenerate'}:{}),...(op==='continue'?{continuationMode:retry?.continuationMode??insertionMode,...((retry?.continuationMode??insertionMode)==='next'?{chapterTitle:retry?.chapterTitle??chapterTitle}:{})}:{}),prompt:instruction,operation:op,model:retry?.model??model,temperature:retry?.temperature??temperature,maxOutputTokens,...prepared};
      const fingerprint=JSON.stringify(values);if(retry||pendingStart.current?.fingerprint!==fingerprint)pendingStart.current={fingerprint,id:crypto.randomUUID()};
      const input:AIInput={...values,id:pendingStart.current!.id};const {request}=await api<{request:AIRequest}>(`${base}/requests`,'POST',input);
      try{localStorage.setItem(`ai-flight-${projectId}`,request.id);}catch{}if(!alive.current)return;setRequests(prev=>[request,...prev.filter(r=>r.id!==request.id)]);setActive(request.status==='running'?request.id:null);if(!current||request.status==='completed')selectCurrent(request.id);pendingStart.current=null;
    }catch(e){if(alive.current)setError((e as Error).message);try{await history();}catch{}}
    finally{sending.current=false;if(alive.current)setBusy(false);}
  }
  async function cancel(){if(!active)return;setBusy(true);try{await api(`${base}/requests/${active}/cancel`,'POST',{});await history();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  return <div className="ai-panel"><div className="section-heading"><h2>AI 協作寫作</h2><button className="text-button" onClick={()=>setSetup(true)}>展示／自接說明</button></div>
    <details className="byok-box" open={hasByokKey}>
      <summary>{hasByokKey?'已連接您的 Gemini API Key（實際 AI 生成中）':'輸入您的 Gemini API Key（可選，實際體驗 AI 寫作）'}</summary>
      <p className="hint">金鑰僅儲存在您的瀏覽器 localStorage，直接連線至 Google Gemini API，不會傳送給作者或任何第三方伺服器。</p>
      <div className="byok-row">
        <input type="password" aria-label="Gemini API Key" value={apiKeyInput} onChange={e=>setApiKeyInput(e.target.value)} placeholder="貼上您的 AIza... Gemini API Key" disabled={busy||!!active}/>
        <button type="button" className="secondary" disabled={busy||!!active} onClick={()=>void applyByokKey()}>套用並載入模型</button>
        {hasByokKey&&<button type="button" className="text-button" disabled={busy||!!active} onClick={()=>void resetToMockMode()}>清除金鑰（切回展示模式）</button>}
      </div>
    </details>
    <p className="hint">{config?.mode==='mock'?'模擬展示模式：目前未填入 API Key，僅載入固定示範回應（不連線、不計費）。':config?.configured?'已啟用訪客自填金鑰（BYOK）：請選擇模型並輸入指令，將直接呼叫您的 Gemini API。':'尚未設定 Gemini API Key。'}</p><button className="text-button" disabled={busy||!!active} onClick={()=>{setBusy(true);void api<AIConfig>('/api/ai/config').then(value=>{setConfig(value);setModels([]);setModel('');setError('');}).catch(e=>setError(e.message)).finally(()=>setBusy(false));}}>重新檢查設定</button>
    {error&&<div className="alert error" role="alert">{error}</div>}
    <div className="ai-model-row"><label className="field">{hasByokKey?'Gemini 模型':'示範回應'}<select aria-label={hasByokKey?'Gemini 模型':'示範回應'} value={model} onChange={e=>setModel(e.target.value)} disabled={busy||!!active}><option value="">請載入並選擇模型</option>{models.map(m=><option value={m.id} key={m.id}>{m.name} · {m.id}</option>)}</select></label><button className="secondary" disabled={busy||!!active||!config?.configured} onClick={()=>void loadModels()}>載入可用模型</button></div>
    <label className="field">操作<select aria-label="AI 操作" value={operation} onChange={e=>setOperation(e.target.value as Operation)}>{Object.entries(operationLabels).map(([id,label])=><option value={id} key={id}>{label}</option>)}</select></label>
    {operation==='continue'?<label className="field">插入位置<select aria-label="AI 插入位置" value={insertionMode} onChange={e=>setInsertionMode(e.target.value as ContinuationMode)}><option value="current">接續目前章節（游標所在章節的結尾）</option><option value="next">新增下一章（正文最後）</option><option value="position">指定位置（游標／選取段落之後）</option></select>{insertionMode==='next'&&<input aria-label="新章標題" maxLength={160} value={chapterTitle} onChange={e=>setChapterTitle(e.target.value)} placeholder="例如：第十二章 雨後"/>}<span className="hint">請先在右側定位目前章節或插入位置。新增章節時，候選只需正文，標題會在採納後建立。</span></label>:operation==='chapter'?<label className="field">替換哪一章<select aria-label="替換目標章節" value={chapterAt} onChange={e=>setChapterAt(e.target.value)}><option value="">請明確選擇要替換的章節</option>{targets.map(c=><option key={c.at} value={c.at}>{c.label}</option>)}</select><span className="hint">保留章標題，只替換本章正文；採納前會顯示原文與候選。{!targets.length&&'請先在正文建立 Markdown 章標題。'}</span></label>:!isDiscussion(operation)&&<p className="target-note">已選取 {selection.text.length} 字元。請在右側選取需修改段落；只會替換這個範圍。</p>}
    {operation==='continue'&&<p className="target-note">預定插入：{insertionDescription(manuscript,continuationTarget(manuscript,selection.to,insertionMode).from)}</p>}
    <details className="ai-parameters"><summary>生成參數</summary><p className="hint">輸出額度包含模型思考與正文，預設 8,192 Token。要求較長正文時可分段生成；Token 並不等於中文字數。</p><div className="form-row"><label className="field">Temperature<input aria-label="Temperature" type="number" min={0} max={2} step={0.1} value={temperature} onChange={e=>setTemperature(Number(e.target.value))}/></label><label className="field">輸出 Token 上限<input aria-label="輸出 Token 上限" type="number" min={128} max={8192} value={maxOutputTokens} onChange={e=>setMaxOutputTokens(Number(e.target.value))}/></label></div></details>
    <label className="field">作者指令<textarea aria-label="AI 作者指令" rows={5} maxLength={8000} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="說明人物行動、情節、對話、語氣或修改方向……"/></label>
    <p className="hint">{hasByokKey?'已啟用訪客自填金鑰模式：生成將直接呼叫您的 Gemini API（依您的 Google 配額計費）。':'目前為展示模式（不呼叫 AI、不計費）；若想體驗真實生成，可在上方展開輸入自己的 Gemini API Key。'}</p>
    <div className="action-group"><button className="primary" disabled={busy||!!active||!model||!prompt.trim()} onClick={()=>void send()}>{config?.mode==='mock'?'生成模擬回應':isDiscussion(operation)?'送出討論（可能計費）':'生成候選（可能計費）'}</button>{active&&<button className="secondary" disabled={busy} onClick={()=>void cancel()}>取消生成</button>}<button className="text-button" disabled={busy} onClick={()=>void history().catch(e=>setError(e.message))}>重新載入紀錄</button></div>
    <p className="hint">{hasByokKey?'金鑰與作品皆僅保存於您自己的瀏覽器，不會經過作者伺服器。':'展示回應沒有 Token 用量或費用。正式創作版保留在作者本機，不包含於此網站。'}</p>
    <div className="ai-current" ref={resultArea}><h3>本次創作工作區</h3>
      {!current&&!active&&<p className="hint">輸入指令並生成，最新候選會顯示在這裡。採納成功後自動清空。</p>}
      {active&&active!==current&&requests.find(r=>r.id===active)&&<RequestCard request={requests.find(r=>r.id===active)!} editable={false} stale={false} busy={true} onRetry={()=>{}} onReject={async()=>{}} onAccept={async()=>{}}/>}
      {requests.filter(r=>r.id===current).map(request=><RequestCard key={`${request.id}:${request.candidate?.id??'stream'}`} projectId={projectId} editable request={request} location={request.operation==='chapter'?'替換「'+(targets.find(c=>c.at===request.chapterAt)?.label??'原指定章節')+'」正文，保留章標題':insertionDescription(manuscript,request.from)} onLocate={()=>locate(request)} stale={request.revision!==currentRevision||request.context.bibleRevision!==bibleRevision||dirty} busy={busy||!!active} onRetry={(source,action)=>send(request,source,action)} onReject={async(candidateId)=>{await api(`${base}/candidates/${candidateId}/reject`,'POST',{});selectCurrent(null);await history();}} onAccept={async(candidateId,text,candidateRevision)=>{await accept(candidateId,text,request,candidateRevision);finishCurrent();void history().catch(e=>setError(e.message));}}/>)}
      {requests[0]?.error&&requests[0].id!==current&&<p className="context-warning" role="status">{requests[0].error}</p>}
    </div>
    <details className="ai-history"><summary>生成歷史 · {requests.length} 筆（未處理 {requests.filter(r=>r.candidate?.status==='pending').length} 筆）</summary>
      <p className="hint">候選原稿、已儲存的編輯與採納結果保存在工作室；未完成儲存的編輯另備份於這個瀏覽器。可載入過去稿件，或從正文版本歷史恢復已採納的內容。</p>
      {requests.length>=30&&more&&<button className="text-button" onClick={()=>{const oldest=requests.at(-1);if(!oldest)return;void api<{requests:AIRequest[]}>(`${base}/requests?before=${oldest.id}`).then(result=>{setRequests(prev=>[...prev,...result.requests.filter(r=>!prev.some(p=>p.id===r.id))]);if(result.requests.length<30)setMore(false);}).catch(e=>setError(e.message));}}>載入更早紀錄</button>}
      {requests.filter(r=>r.id!==current&&r.id!==active).map(request=><div key={request.id}><button className="secondary" disabled={busy||!!active} onClick={()=>selectCurrent(request.id)}>載入此筆至工作區</button><RequestCard request={request} onLocate={()=>locate(request)} editable={false} stale busy={busy||!!active} onRetry={(source,action)=>send(request,source,action)} onReject={async()=>{}} onAccept={async()=>{}}/></div>)}
    </details>
    {setup&&<Modal title="展示與自接 API（BYOK）安全說明" onClose={()=>setSetup(false)}><p>1. 預設為純前端模擬展示模式（無後端、不連線、不計費）。</p><p>2. 若填入您的 Google Gemini API Key，金鑰僅儲存在您自己瀏覽器的 localStorage，可隨時點擊「清除金鑰」移除；公開程式碼不含任何金鑰，CSP 亦僅允許連線至 Google 官方 Gemini API。</p><p>3. 小說正文與角色設定僅保存於您的瀏覽器；僅在您填入個人 Key 並送出生成時，才會將該次上下文直接傳送至 Gemini API。若遇額度不足（429）或金鑰錯誤（401/403），系統會顯示提示且不會改動正文。</p><p>4. 如需下載完整程式到自己電腦執行或自行串接雲端功能，可點擊頁面頂部的「下載程式碼 / GitHub」。</p><button className="primary" onClick={()=>setSetup(false)}>知道了</button></Modal>}
  </div>;
}
function RequestCard({projectId,request,editable,stale,busy,location,onLocate,onRetry,onReject,onAccept}:{projectId?:string;request:AIRequest;editable:boolean;stale:boolean;busy:boolean;location?:string;onLocate?:()=>Promise<void>;onRetry:(source?:Candidate,action?:'revise'|'regenerate')=>void|Promise<void>;onReject:(candidateId:string)=>Promise<void>;onAccept:(candidateId:string,text:string,candidateRevision:number)=>Promise<void>}){
  const candidate=request.candidate;
  const draftEdit=useCandidateEdit(projectId??request.projectId,candidate,editable);
  const edited=draftEdit.text;const draftNotice=draftEdit.notice;const setDraftNotice=draftEdit.setNotice;
  const [partial,setPartial]=useState('');const [preview,setPreview]=useState<string|null>(null);const [error,setError]=useState('');const [saving,setSaving]=useState(false);
  function saveEdit(text:string,explicitClear=false){draftEdit.change(text,explicitClear);setPartial('');}
  async function retryCandidate(action:'revise'|'regenerate'){
    setSaving(true);setError('');
    try{const source=candidate?.status==='pending'?await draftEdit.flush():undefined;await onRetry(source,source?action:undefined);}catch(e){setError((e as Error).message);}finally{setSaving(false);}
  }
  const status={running:'生成中',completed:'已完成',failed:'失敗',cancelled:'已取消',interrupted:'服務中斷'}[request.status];
  const ordinaryAppend=request.operation==='continue'&&request.from===request.to;
  async function apply(text=preview){if(!candidate||text===null||saving)return;setSaving(true);setError('');try{const saved=await draftEdit.flush();await onAccept(candidate.id,text,saved.editRevision);setPreview(null);}catch(e){setError((e as Error).message);}finally{setSaving(false);}}
  return <article className="ai-request"><div className="ai-request-header"><strong>{operationLabels[request.operation]} · {status}</strong><span>{request.isMock?'模擬模式':request.model}</span></div><time>{new Date(request.createdAt).toLocaleString('zh-TW')}</time><p className="ai-user-prompt">{request.prompt}</p>
    {request.context.warnings.map(w=><p className="context-warning" key={w}>{w}</p>)}<details className="ai-context"><summary>上下文與 Token 紀錄</summary><p>正文 {request.context.manuscriptEnd-request.context.manuscriptStart} / {request.context.manuscriptTotal} 字元；近期討論 {request.context.recentMessages} 則。</p><p>輸入 {request.usage.input??'未提供'} · 輸出 {request.usage.output??'未提供'} · 思考 {request.usage.thinking??'未提供'} · 總計 {request.usage.total??'未提供'} Token。費用：尚未估算。</p></details>
    {(error||draftEdit.error)&&<div className="alert error" role="alert">{error||draftEdit.error}</div>}{request.error&&<p className="context-warning" role="status">{request.error}</p>}
    {request.status==='running'&&<><p className="hint" role="status">接收回應中，正式正文尚未改動…</p><pre className="ai-stream">{request.response||'等待模型回應…'}</pre></>}
    {request.status!=='running'&&request.status!=='completed'&&request.response&&<details><summary>查看未完成回應（不可採用）</summary><pre className="ai-stream">{request.response}</pre></details>}
    {request.status==='completed'&&isDiscussion(request.operation)&&<MarkdownPreview text={request.response}/>}
    {candidate&&<><div className="candidate-state">{candidate.status==='pending'?'尚未採用的候選草稿':candidate.status==='accepted'?'已由作者採用':candidate.status==='superseded'?'已由新版本取代':'已放棄（保留紀錄）'}</div>{candidate.status==='pending'&&editable?<>
      {location&&<p className="target-note">採納位置：{location}</p>}
      <details><summary>{request.from===request.to?`插入位置：第 ${request.from} 字元後`:`原文範圍：第 ${request.from+1}–${request.to} 字元`}</summary><pre className="ai-original">{request.originalText||'（插入，不替換原文）'}</pre></details>
      <label className="field">候選正文（可先修改或選取其中一部分）<textarea aria-label="候選正文" rows={6} maxLength={100000} value={edited} readOnly={busy||saving} onChange={e=>saveEdit(e.target.value)} onSelect={e=>{const field=e.currentTarget;setPartial(field.value.slice(field.selectionStart,field.selectionEnd));}}/></label>
      {draftNotice&&<p className="context-warning" role="status">{draftNotice}</p>}
      {!candidate.content.trim()&&<p className="alert error" role="alert">工作室保存的原始候選為空，請保留生成紀錄並檢查回應；未修改正式正文。</p>}
      <div className="action-group"><button className="text-button" disabled={busy||!candidate.content.trim()} onClick={()=>{if(edited.trim()&&edited!==candidate.content&&!window.confirm('恢復原始生成內容會取代目前候選編輯，確定繼續？'))return;saveEdit(candidate.content);setDraftNotice('已恢復工作室保存的原始候選；正式正文未改動。');}}>恢復原始生成內容</button><button className="text-button" disabled={busy||!edited.trim()} onClick={()=>{if(window.confirm('確定清空這份候選編輯？原始生成內容仍保留，可隨時恢復；不會修改正式正文。')){saveEdit('',true);setDraftNotice('此候選曾由作者明確清除，仍可恢復原始生成內容。');}}}>明確清除候選內容</button></div>
      <p className="hint" role="status">候選編輯：{draftEdit.status}。先備份於瀏覽器，再保存至工作室；不建立正文快照。</p>
      {draftEdit.error&&<button className="text-button" onClick={()=>void draftEdit.flush().catch(e=>setError(e.message))}>重試儲存候選</button>}
      {draftEdit.latest&&<details open><summary>比較工作室最新候選</summary><pre>{draftEdit.latest.editedContent}</pre><p className="hint">目前編輯欄保留你的文字。確認比較後才可覆寫。</p><button className="secondary" disabled={busy||saving} onClick={()=>void draftEdit.resolveConflict().catch(e=>setError(e.message))}>以目前編輯覆寫這個版本</button></details>}
      {stale&&<p className="context-warning">正文版本已變更或尚未儲存。此草稿不能直接套用，請重新選取範圍再生成。</p>}
      <div className="action-group"><button className="primary" disabled={busy||saving||stale||!edited.trim()} onClick={()=>ordinaryAppend?void apply(edited):setPreview(edited)}>{saving?'採納中…':ordinaryAppend?'採納':'預覽採用此草稿'}</button>{partial&&<button className="secondary" disabled={busy||stale} onClick={()=>ordinaryAppend?void apply(partial):setPreview(partial)}>採用選取文字</button>}<button className="text-button" disabled={busy} onClick={()=>void draftEdit.flush().then(()=>onReject(candidate.id)).catch(e=>setError(e.message))}>放棄本次候選</button></div>
    </>:<pre className="ai-stream">{candidate.acceptedContent??edited}</pre>}</>}
    {candidate?.status==='accepted'&&onLocate&&<button className="secondary" onClick={()=>void onLocate().catch(e=>setError(e.message))}>在正文中定位此採納內容</button>}
    {editable&&candidate?.status==='pending'&&<button className="secondary" disabled={busy||saving||stale} onClick={()=>void retryCandidate('revise')}>依作者指令修改目前候選</button>}
    {editable&&request.status!=='running'&&<button className="text-button regenerate" disabled={busy||saving} onClick={()=>void retryCandidate('regenerate')}>用此指令重新生成（採用目前輸出上限）{request.isMock?'':'（可能計費）'}</button>}
    {preview!==null&&candidate&&<Modal wide title="確認採用 AI 候選內容" onClose={()=>{if(!saving)setPreview(null);}}>{location&&<p className="target-note">採納位置：{location}</p>}<p className="hint">{request.from===request.to?`會在第 ${request.from} 字元後插入文字，不替換正文。`:`只替換第 ${request.from+1}–${request.to} 字元；未選取內容不變。`}套用前會建立版本。</p>{error&&<div className="alert error" role="alert">{error}</div>}<h3>原文</h3><pre className="ai-original">{request.originalText||'（插入位置）'}</pre><h3>將採用的文字</h3><div className="import-body"><MarkdownPreview text={request.continuationMode==='next'?`## ${request.chapterTitle}\n\n${preview}`:preview}/></div><div className="modal-actions"><button className="secondary" disabled={saving} onClick={()=>setPreview(null)}>取消</button><button className="primary" disabled={saving||stale} onClick={()=>void apply()}>{saving?'套用中…':'確認採用並套用'}</button></div></Modal>}
  </article>;
}
