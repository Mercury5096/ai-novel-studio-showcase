import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from './api.ts';
export function useAutosave<T>(initial: T, initialRevision: number, save: (value: T, revision: number) => Promise<number>) {
  const [value,setValue] = useState(initial); const current = useRef(initial); const saved = useRef(JSON.stringify(initial));
  const revision = useRef(initialRevision); const active = useRef<Promise<void> | null>(null); const saveRef = useRef(save); saveRef.current = save;
  const [status,setStatus] = useState('已儲存'); const [error,setError] = useState(''); const paused = useRef(false); const conflict = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const dirty = useCallback(() => JSON.stringify(current.current) !== saved.current,[]);
  const flush = useCallback(async () => {
    if (active.current) await active.current;
    if (!dirty()) return;
    if (conflict.current) throw new Error('存在版本衝突，請先下載本機草稿再重新載入。');
    paused.current = false;
    const task = async () => {
      while (dirty()) {
        const snapshot = current.current; const serialized = JSON.stringify(snapshot);
        if (mounted.current) { setStatus('儲存中…'); setError(''); }
        try {
          revision.current = await saveRef.current(snapshot,revision.current); saved.current = serialized;
        } catch (e) {
          paused.current = true; if (e instanceof ApiError && e.status === 409) conflict.current = true;
          if (mounted.current) { setStatus('尚未儲存'); setError((e as Error).message); }
          throw e;
        }
      }
      if (mounted.current) setStatus('已儲存');
    };
    const promise = task(); active.current = promise;
    try { await promise; } finally { if (active.current === promise) active.current = null; }
  },[dirty]);
  useEffect(() => {
    if (!dirty() || paused.current) return;
    const timer = setTimeout(() => { void flush().catch(() => {}); },800);
    return () => clearTimeout(timer);
  },[value,dirty,flush]);
  function change(next: T) { current.current = next; setValue(next); if (!paused.current) setStatus('等待儲存…'); }
  function replace(next: T, nextRevision: number) {
    current.current = next; saved.current = JSON.stringify(next); revision.current = nextRevision; paused.current = false; conflict.current = false;
    setValue(next); setStatus('已儲存'); setError('');
  }
  return { value,change,flush,replace,dirty,status,error,revision,current };
}
