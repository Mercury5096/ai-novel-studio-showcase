import { useEffect, useRef, useState } from 'react';
import type { Candidate } from '../server/ai-types.ts';
import { api } from './api.ts';
import { readCandidateDraft, encodeCandidateDraft } from './candidateDraft.ts';

// One mutable edit per candidate. No manuscript snapshots are created here.
export function useCandidateEdit(projectId:string,candidate:Candidate|null,editable=true){
  const legacyKey=`ai-draft-${candidate?.id}`;
  const [tabId]=useState(()=>{
    try{const value=sessionStorage.getItem('ai-editor-tab')??crypto.randomUUID();sessionStorage.setItem('ai-editor-tab',value);return value;}
    catch{return crypto.randomUUID();}
  });
  const key=`${legacyKey}-tab-${tabId}`;
  const [initial]=useState(()=>{
    const server=candidate?.editedContent??candidate?.content??'';
    if(!editable)return {text:server,server,revision:candidate?.editRevision??1,notice:'',conflict:false};
    try{
      const backup=candidate?(localStorage.getItem(key)??localStorage.getItem(legacyKey)):null;
      const restored=readCandidateDraft(server,backup);
      let baseRevision=1;
      try{baseRevision=JSON.parse(backup??'null')?.revision??1;}catch{}
      const different=restored.text!==server;
      return {...restored,server,revision:candidate?.editRevision??1,conflict:different&&baseRevision!==(candidate?.editRevision??1)};
    }catch{return {text:server,server,revision:candidate?.editRevision??1,notice:'無法讀取瀏覽器備份，已載入工作室候選。',conflict:false};}
  });
  const [text,setText]=useState(initial.text);const current=useRef(initial.text);
  const saved=useRef(initial.server);const revision=useRef(initial.revision);
  const blocked=useRef(initial.conflict);const active=useRef<Promise<Candidate>|null>(null);
  const last=useRef(candidate);const alive=useRef(true);const localFailed=useRef(false);
  const [error,setError]=useState(initial.conflict?'本機編輯與工作室版本不同，已保留你的文字，請比較後處理。':'');
  const [notice,setNotice]=useState(initial.notice);const [status,setStatus]=useState(initial.text===initial.server?'已儲存':'等待儲存…');
  const [latest,setLatest]=useState<Candidate|null>(initial.conflict?candidate:null);
  function backup(){
    try{localStorage.setItem(key,JSON.stringify({...JSON.parse(encodeCandidateDraft(current.current,!current.current.trim())),revision:revision.current}));localFailed.current=false;}
    catch{localFailed.current=true;throw new Error('瀏覽器備份失敗，請先複製候選文字，並重試儲存。');}
  }
  async function flush():Promise<Candidate>{
    if(active.current)await active.current;
    if(blocked.current)throw new Error('候選有版本衝突，已保留本機文字，請先比較最新版本。');
    if(!candidate)throw new Error('候選尚未產生。');
    const task=async()=>{
      while(current.current!==saved.current){
        const sending=current.current;
        if(alive.current){setStatus('儲存中…');setError('');}
        try{
          const result=await api<{candidate:Candidate}>(`/api/projects/${projectId}/ai/candidates/${candidate.id}/draft`,'PUT',{text:sending,revision:revision.current});
          revision.current=result.candidate.editRevision;saved.current=sending;last.current=result.candidate;
          // Acknowledged revision also applies to keystrokes queued during this save.
          backup();
          // Compatibility backup contains only acknowledged server content.
          try{localStorage.setItem(legacyKey,JSON.stringify({...JSON.parse(encodeCandidateDraft(sending,!sending.trim())),revision:revision.current}));}catch{}
        }catch(e){
          if((e as {status?:number}).status===409){
            blocked.current=true;
            try{const result=await api<{request:{candidate:Candidate}}>(`/api/projects/${projectId}/ai/requests/${candidate.requestId}`);if(alive.current)setLatest(result.request.candidate);}catch{}
          }
          if(alive.current){setStatus('尚未儲存');setError((e as Error).message);}
          throw e;
        }
      }
      if(alive.current)setStatus('已儲存');
      return last.current!;
    };
    const promise=task();active.current=promise;
    try{return await promise;}finally{if(active.current===promise)active.current=null;}
  }
  function change(next:string,explicitClear=false){
    if(!next.trim()&&!explicitClear){setError('空白輸入未覆蓋已保存的候選；如要清空，請使用「明確清除候選內容」。');return;}
    current.current=next;setText(next);setNotice('');if(!blocked.current)setError('');setStatus('等待儲存…');
    try{backup();}catch(e){setError((e as Error).message);}
  }
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  useEffect(()=>{
    if(!editable||!candidate||candidate.status!=='pending'||blocked.current||current.current===saved.current)return;
    const timer=setTimeout(()=>void flush().catch(()=>{}),500);
    return()=>clearTimeout(timer);
  },[text,candidate?.id,editable]);
  useEffect(()=>{
    const warn=(event:BeforeUnloadEvent)=>{if(localFailed.current||blocked.current){event.preventDefault();event.returnValue='';}};
    window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);
  },[]);
  async function resolveConflict(){
    if(!latest||latest.status!=='pending')throw new Error('候選已處理，請保留文字並重新載入紀錄。');
    revision.current=latest.editRevision;saved.current=latest.editedContent;blocked.current=false;setLatest(null);
    await flush();
  }
  return {text,change,flush,error,notice,setNotice,status,latest,resolveConflict};
}
