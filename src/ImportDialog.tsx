import { chapters } from '../server/chapters.ts';
import { useState } from 'react';
import type { ChangeEvent } from 'react';
import { api } from './api.ts';
import { MarkdownPreview, Modal } from './components.tsx';
import type { ImportPreview, ImportTarget, ImportOptions } from '../server/writing-types.ts';
import { countWords } from '../server/writing-types.ts';
export function ImportDialog({ replace = false, onClose, onImport }: { replace?: boolean; onClose: () => void; onImport: (text: string, title: string, target?: ImportTarget, options?:ImportOptions) => Promise<void> }) {
  const [text, setText] = useState(''); const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [title, setTitle] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [format,setFormat]=useState<'md'|'txt'>('md');const [single,setSingle]=useState(false);const [chapterTitle,setChapterTitle]=useState('第一章');
  const [mode,setMode]=useState<'new'|'continue'>('new');
  async function fileChanged(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; setPreview(null); setError(''); if (!file) return;
    setBusy(true);
    try {
      if (file.size > 4000000) throw new Error('檔案上限 4 MB。');
      let value: string;
      try { value = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); } catch { throw new Error('請使用 UTF-8 編碼的 MD 或 TXT 檔案。'); }
      const format=/\.txt$/i.test(file.name)?'txt':'md';setFormat(format);setSingle(false);
      const result = await api<ImportPreview>('/api/markdown/preview','POST',{ text:value, options:{format} });
      setText(value); setPreview(result); setMode(result.existingProject?'continue':'new');setTitle(result.title || file.name.replace(/\.[^.]+$/, '').slice(0,120) || '匯入的作品');
    } catch(e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function apply() {
    if (!preview || busy) return; setBusy(true); setError('');
    try { await onImport(text,title,!replace&&mode==='continue'?preview.existingProject:undefined,{format,...(format==='txt'&&single?{chapterTitle}: {})}); onClose(); } catch(e) { setError((e as Error).message); setBusy(false); }
  }
  const displayedContent=format==='txt'&&single?'## '+chapterTitle.trim()+'\n\n'+(preview?.content??''):preview?.content??'';
  return <Modal wide title={replace ? '匯入 MD／TXT 至目前作品' : '匯入既有小說'} onClose={() => { if (!busy) onClose(); }}>
    <p className="modal-intro">{replace ? '預覽後確認替換正式正文；系統會先保留目前正文快照。作品名稱與設定維持原樣。' : '載入小說正文後即可繼續寫作。若辨識到原作品，可選擇繼續原作品或另建一部。'} 支援 UTF-8 MD 與 TXT；MD 支援 YAML Frontmatter。</p>
    {error && <div className="alert error" role="alert">{error}</div>}
    <label className="file-picker">選擇 MD 或 TXT 檔案<input aria-label="選擇 MD 或 TXT 檔案" type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" onChange={e => void fileChanged(e)} disabled={busy}/></label>
    {busy && !preview && <p role="status">讀取並驗證中…</p>}
    {preview && <><div className="import-summary"><strong>{countWords(displayedContent).toLocaleString('zh-TW')} 字</strong><span>正文與 Frontmatter 已分離</span></div>{!replace&&preview.existingProject&&<label className="field">載入方式<select aria-label="載入方式" value={mode} onChange={e=>setMode(e.target.value as 'new'|'continue')}><option value="continue">繼續原作品《{preview.existingProject.title}》</option><option value="new">另建獨立作品</option></select></label>}{!replace&&mode==='new'&&<label className="field">新作品名稱<input aria-label="匯入作品名稱" maxLength={120} value={title} onChange={e => setTitle(e.target.value)}/></label>}
      {!replace&&mode==='continue'&&<p className="import-warning">確認後會用檔案正文替換原作品正文，並先保留原文快照；原作品的筆名與故事設定保留，發布狀態重設為草稿。</p>}
      {preview.warnings.map(w => <p className="hint" key={w}>{w}</p>)}
      <details><summary>Frontmatter 資料</summary><pre className="raw-preview">{JSON.stringify(preview.frontmatter,null,2)}</pre></details>
      {format==='txt'&&!chapters(preview.content).length&&<><label className="field">章節處理<select aria-label="TXT 章節處理" value={single?'single':'preserve'} onChange={e=>setSingle(e.target.value==='single')}><option value="preserve">完整保留全文，暫不分章</option><option value="single">指定為單一章節</option></select></label>{single&&<label className="field">章節名稱<input aria-label="TXT 章節名稱" maxLength={160} value={chapterTitle} onChange={e=>setChapterTitle(e.target.value)}/></label>}</>}
      <div className="import-body"><MarkdownPreview text={displayedContent}/></div>
      {replace && <p className="import-warning">確認後會替換整份正文。可從版本歷史還原匯入前的內容。</p>}
    </>}
    <div className="modal-actions"><button className="secondary" disabled={busy} onClick={onClose}>取消</button><button className="primary" disabled={busy || !preview || (single&&!chapterTitle.trim()) || (!replace&&mode==='new'&&!title.trim())} onClick={() => void apply()}>{busy ? '處理中…' : replace ? '確認替換正文' : mode==='continue' ? '確認載入並繼續原作品' : '確認匯入新作品'}</button></div>
  </Modal>;
}
