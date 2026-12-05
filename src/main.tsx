import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Project, ProjectInput, Status } from '../server/types.ts';
import { statusLabels, statuses } from '../server/types.ts';
import { api } from './api.ts';
import { Modal } from './components.tsx';
import { Workspace } from './Workspace.tsx';
import { ImportDialog } from './ImportDialog.tsx';
import './style.css';

const empty: ProjectInput = { title: '', genre: '', tags: [], status: 'planning', targetWords: 20000, synopsis: '',authorName:'',ageRating:'',publicationStatus:'draft' };
function App() {
  const [navigationOpen,setNavigationOpen]=useState(()=>{try{const saved=localStorage.getItem('studio-navigation-open');return saved===null?!window.matchMedia('(max-width:700px)').matches:saved==='true';}catch{return true;}});
  useEffect(()=>{try{localStorage.setItem('studio-navigation-open',String(navigationOpen));}catch{}},[navigationOpen]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status | 'all'>('all');
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  const [selected, setSelected] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const leaveGuard = useRef<(() => Promise<boolean>) | null>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  async function load() {
    setLoading(true); setError('');
    try { setProjects((await api<{ projects: Project[] }>('/api/projects')).projects); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  async function back() { if (leaveGuard.current && !(await leaveGuard.current())) return; setSelected(null); setNotice(''); await load(); }
  async function editProject(project: Project) {
    try { if (leaveGuard.current && !(await leaveGuard.current())) return; const latest = await api<{project:Project}>(`/api/projects/${project.id}`); setEditing(latest.project); }
    catch(e) { setError((e as Error).message); }
  }
  const visible = projects.filter(p => (status === 'all' || p.status === status) && `${p.title} ${p.genre} ${p.tags.join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()));
  const totalWords = projects.reduce((sum, p) => sum + p.wordCount, 0);
  function closeEditor() { setEditing(null); addButton.current?.focus(); }
  async function save(input: ProjectInput) {
    const isNew = editing === 'new';
    if (!editing) return;
    const result = await api<{ project: Project }>(isNew ? '/api/projects' : `/api/projects/${(editing as Project).id}`, isNew ? 'POST' : 'PUT', { ...input, ...(isNew ? {} : { revision: (editing as Project).revision }) });
    setProjects(prev => [result.project, ...prev.filter(p => p.id !== result.project.id)]);
    if (selected?.id === result.project.id) setSelected(result.project);
    if(isNew)setSelected(result.project);
    setNotice(isNew ? '作品已建立，可以直接輸入開場或補充人物設定。' : '作品設定已儲存。'); closeEditor();
  }
  async function remove() {
    if (!deleting || busy) return;
    setBusy(true); setError('');
    try {
      await api(`/api/projects/${deleting.id}`, 'DELETE', { revision: deleting.revision });
      setProjects(prev => prev.filter(p => p.id !== deleting.id));
      if (selected?.id === deleting.id) setSelected(null);
      setDeleting(null); setNotice('作品已刪除。');
    } catch (e) { setError((e as Error).message); setDeleting(null); }
    finally { setBusy(false); }
  }
  return <div className={`shell${navigationOpen?'':' nav-collapsed'}`}>
    <aside className="sidebar" id="studio-navigation" hidden={!navigationOpen} aria-label="作品導覽">
      <a className="brand" href="/" onClick={e => { e.preventDefault(); void back(); }} aria-label="AI Novel Studio 首頁"><span className="brand-mark">文</span><span>AI Novel Studio<small>你的私人小說工作室</small></span></a>
      <div className="nav-label">創作空間</div>
      <button className="nav-item active" onClick={() => void back()}><span aria-hidden="true">▤</span> 我的作品 <span className="nav-count">{projects.length}</span></button>
      <div className="sidebar-note"><span className="small-icon" aria-hidden="true">✧</span><strong>讓故事，照你的方向生長。</strong><p>每個人物、每段文字，<br/>創作的決定始終在你手中。</p></div>
      <div className="local-status"><span className="dot"/> 本機儲存模式<small>虛構作品 · 瀏覽器儲存</small></div>
    </aside>
    <main>
      <header className="topbar"><div className="topbar-location"><button className="navigation-toggle" aria-controls="studio-navigation" aria-expanded={navigationOpen} aria-label={navigationOpen?'收合導覽列':'展開導覽列'} title={navigationOpen?'收合導覽列，增加創作空間':'展開作品導覽列'} onClick={()=>setNavigationOpen(value=>!value)}><span aria-hidden="true">{navigationOpen?'☰ ‹':'☰'}</span><span>{navigationOpen?'收合導覽':'展開導覽'}</span></button><span>創作空間 <b>/</b> {selected ? '寫作工作台' : '我的作品'}</span></div><span className="private-label">◉ 互動展示版 · 支援自填 Gemini API</span></header>
      <div className="demo-banner" role="note"><span><strong>互動展示</strong> · 虛構作品，可自由編輯與本地匯出。AI 預設為模擬回應，亦可在 AI 面板填入個人 Gemini API Key 實測生成；所有資料與金鑰僅保存於您的瀏覽器。</span><div className="demo-banner__actions"><a className="demo-banner__link" href="https://github.com/Mercury5096/ai-novel-studio-showcase" target="_blank" rel="noreferrer">下載程式碼 / GitHub ↗</a><button type="button" onClick={()=>{if(window.confirm('還原示範資料會清除這個展示版的修改，是否繼續？')){localStorage.removeItem('novel-showcase-v1');window.location.reload();}}}>還原示範</button></div></div><div className={selected ? 'content workspace-content' : 'content'}>
        <section className="page-heading"><div><div className="eyebrow">YOUR STORIES, YOUR VOICE</div><h1>{selected ? selected.title : '我的作品'}</h1><p>{selected ? '作者規劃與正式正文各自保存，故事由你決定。' : '收好每一個靈感，慢慢寫成屬於你的故事。'}</p></div>{selected ? <button className="secondary" onClick={() => void editProject(selected)}>編輯作品設定</button> : <div className="action-group"><button className="secondary" onClick={() => setImporting(true)}>匯入既有小說</button><button ref={addButton} className="primary" onClick={() => { setNotice(''); setEditing('new'); }}><span aria-hidden="true">＋</span> 新增作品</button></div>}</section>
        {error && <div className="alert error" role="alert">{error}<button onClick={() => void load()}>重新整理</button></div>}
        {notice && <div className="alert success" role="status">{notice}<button aria-label="關閉通知" onClick={() => setNotice('')}>×</button></div>}
        {selected ? <Workspace key={`${selected.id}:${selected.revision}`} project={selected} onBack={() => { setSelected(null); setNotice(''); void load(); }} leaveGuard={leaveGuard}/> : <>
          <section className="stats" aria-label="作品統計"><div><span>全部作品</span><strong>{projects.length}<small>部</small></strong></div><div><span>正在寫作</span><strong>{projects.filter(p => p.status === 'writing').length}<small>部</small></strong></div><div><span>已完成作品</span><strong>{projects.filter(p => p.status === 'complete').length}<small>部</small></strong></div><div><span>累計正文字數</span><strong>{totalWords.toLocaleString('zh-TW')}<small>字</small></strong></div></section>
          <section className="library">
            <div className="library-toolbar"><div className="filters" aria-label="創作狀態篩選">{(['all', ...statuses] as const).map(s => <button key={s} aria-pressed={status === s} className={status === s ? 'chosen' : ''} onClick={() => setStatus(s)}>{s === 'all' ? '全部作品' : statusLabels[s]}</button>)}</div><label className="search"><span aria-hidden="true">⌕</span><input aria-label="搜尋作品" placeholder="搜尋名稱、類型或標籤" value={query} onChange={e => setQuery(e.target.value)}/></label></div>
            <div className="list-meta"><span>{loading ? '正在讀取本機作品…' : `共 ${visible.length} 部作品`}</span><span>依最近更新排序</span></div>
            {loading ? <div className="empty panel" role="status">正在載入作品…</div> : visible.length ? <div className="project-grid">{visible.map((p, index) => <article className="project-card" key={p.id}>
              <div className="card-top"><span className="book-icon" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span><span className={`badge ${p.status}`}>{statusLabels[p.status]}</span></div>
              <button className="card-title" onClick={() => setSelected(p)}>{p.title}</button><div className="genre">{p.authorName?`${p.authorName} · `:''}{p.genre || '類型未設定'}</div><p className="card-synopsis">{p.synopsis || '故事還在醞釀，從一個念頭開始。'}</p>
              <div className="tags">{p.tags.slice(0, 3).map(t => <span key={t}>{t}</span>)}{p.tags.length > 3 && <span>＋{p.tags.length - 3}</span>}</div>
              <div className="progress-label"><span>{p.wordCount.toLocaleString('zh-TW')} <small>/ {p.targetWords.toLocaleString('zh-TW')} 字</small></span><span>{Math.floor(p.wordCount / p.targetWords * 100)}%</span></div><progress max={p.targetWords} value={p.wordCount} aria-label={`${p.title} 寫作進度`}/>
              <div className="card-footer"><span>{new Date(p.updatedAt).toLocaleDateString('zh-TW')} 更新</span><button className="text-button" onClick={() => setSelected(p)}>開啟作品 ↗</button></div>
              <div className="card-actions"><button onClick={() => void editProject(p)} aria-label={`編輯 ${p.title}`}>編輯設定</button><button className="danger-text" onClick={() => setDeleting(p)} aria-label={`刪除 ${p.title}`}>刪除</button></div>
            </article>)}</div> : <section className="empty panel"><div className="empty-illustration" aria-hidden="true">文<span>✧</span></div><h2>{projects.length ? '沒有符合條件的作品' : '你的下一個故事，從這裡開始'}</h2><p>{projects.length ? '試著調整搜尋文字或創作狀態。' : '不必先想好所有情節。取個名字，就能為靈感留下一個位置。'}</p><button className="primary" onClick={() => { if (projects.length) { setQuery(''); setStatus('all'); } else setEditing('new'); }}>{projects.length ? '清除篩選' : '＋ 建立第一部作品'}</button></section>}
          </section>
          <footer className="page-footer"><span>示範資料僅存於此瀏覽器，不上傳、不連接 AI。</span><span>AI Novel Studio · 0.3</span></footer>
        </>}
      </div>
    </main>
    {editing && <ProjectForm key={editing === 'new' ? 'new' : editing.id} project={editing === 'new' ? undefined : editing} onClose={closeEditor} onSave={save}/>}
    {importing && <ImportDialog onClose={() => setImporting(false)} onImport={async (text,title,target,options) => {
      if(target){await api(`/api/projects/${target.id}/import`,'POST',{text,revision:target.revision,options});const result=await api<{project:Project}>(`/api/projects/${target.id}`);await load();setSelected(result.project);setNotice('已載入原作品繼續寫作，原正文快照已保留。');}
      else{const result = await api<{project:Project}>('/api/projects/import','POST',{text,title,options}); await load(); setSelected(result.project); setNotice('已匯入並建立新作品。');}
    }}/>}
    {deleting && <Modal title="刪除作品" onClose={() => { if (!busy) setDeleting(null); }}><p>確定刪除《{deleting.title}》？作品及其相關資料將永久移除，此操作無法復原。</p><div className="modal-actions"><button className="secondary" disabled={busy} onClick={() => setDeleting(null)}>保留作品</button><button className="danger" disabled={busy} onClick={() => void remove()}>{busy ? '刪除中…' : '確認刪除'}</button></div></Modal>}
  </div>;
}
function ProjectForm({ project, onClose, onSave }: { project?: Project; onClose: () => void; onSave: (input: ProjectInput) => Promise<void> }) {
  const [form, setForm] = useState<ProjectInput>(project ?? { ...empty });
  const [tags, setTags] = useState(project?.tags.join('、') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dirty = JSON.stringify(form) !== JSON.stringify(project ?? empty) || tags !== (project?.tags.join('、') ?? '');
  function close() { if (!busy && (!dirty || window.confirm('尚未儲存的作品設定將捨棄，確定關閉？'))) onClose(); }
  useEffect(() => { const handler = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault(); }; window.addEventListener('beforeunload', handler); return () => window.removeEventListener('beforeunload', handler); }, [dirty]);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return; setBusy(true); setError('');
    try { await onSave({ ...form, tags: tags.split(/[,，、]/).map(t => t.trim()).filter(Boolean) }); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <Modal title={project ? '編輯作品設定' : '建立新作品'} onClose={close}><p className="modal-intro">先留下故事的起點，設定隨時可以調整。</p><form onSubmit={submit}>
    {error && <div className="alert error" role="alert">{error}</div>}
    <fieldset disabled={busy}><label>作品名稱 <span className="required">必填</span><input autoFocus required maxLength={120} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="為這個故事取個名字"/></label>
    <details open={project?true:undefined}><summary>更多作品設定（可稍後填寫）</summary><div className="form-row"><label>發布筆名<input aria-label="發布筆名" maxLength={80} value={form.authorName} onChange={e=>setForm({...form,authorName:e.target.value})} placeholder="這部作品顯示的作者名稱"/><small>每部作品各自設定，可使用不同筆名。</small></label><label>作品分級<input aria-label="作品分級" maxLength={40} value={form.ageRating} onChange={e=>setForm({...form,ageRating:e.target.value})} placeholder="例如：全年齡、18+"/><small>與故事設定中的成人分級同步。</small></label></div>
    <div className="form-row"><label>類型<input maxLength={40} value={form.genre} onChange={e => setForm({ ...form, genre: e.target.value })} placeholder="例如：BL、GL、BG"/></label><label>創作狀態<select aria-label="創作狀態" value={form.status} onChange={e => setForm({ ...form, status: e.target.value as Status })}>{statuses.map(s => <option key={s} value={s}>{statusLabels[s]}</option>)}</select></label></div>
    <div className="form-row"><label>目標字數<input type="number" required min={1} max={1000000} step={1} value={form.targetWords} onChange={e => setForm({ ...form, targetWords: Number(e.target.value) })}/></label><label>標籤<input value={tags} onChange={e => setTags(e.target.value)} placeholder="古代、溫柔、日常"/><small>以頓號或逗號分隔，最多 12 個</small></label></div>
    <label>故事簡介<textarea rows={4} maxLength={4000} value={form.synopsis} onChange={e => setForm({ ...form, synopsis: e.target.value })} placeholder="一句話、一個場景，或還沒成形的念頭……"/></label>
    <label>後續發布狀態<select aria-label="後續發布狀態" value={form.publicationStatus} onChange={e=>setForm({...form,publicationStatus:e.target.value as ProjectInput['publicationStatus']})}><option value="draft">草稿，僅保存</option><option value="ready">可發布，供後續發布流程讀取</option></select><small>可發布需有正文、筆名、分級且已完稿。修改正文或故事設定後會重設為草稿。目前不會自動上傳或發布。</small></label>
    </details></fieldset><div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={close}>取消</button><button className="primary" disabled={busy} type="submit">{busy ? '儲存中…' : project ? '儲存設定' : '建立作品'}</button></div>
  </form></Modal>;
}
createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
