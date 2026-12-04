import { useEffect, useRef } from 'react';
import { basicSetup } from 'codemirror';
import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Transaction } from '@codemirror/state';
import { markdown } from '@codemirror/lang-markdown';
import { undo, redo } from '@codemirror/commands';
import { closeSearchPanel, findNext, findPrevious, openSearchPanel, search, SearchQuery, setSearchQuery } from '@codemirror/search';
import type { EditorSelection } from '../server/ai-types.ts';
function searchPanel(view: EditorView) {
  const dom = document.createElement('div'); dom.className = 'cm-search';
  const input = document.createElement('input'); input.name = 'search'; input.placeholder = '尋找正文'; input.setAttribute('aria-label','尋找正文');
  input.oninput = () => view.dispatch({ effects:setSearchQuery.of(new SearchQuery({search:input.value,literal:true})) });
  input.onkeydown = e => { if(e.key==='Enter'){e.preventDefault();(e.shiftKey?findPrevious:findNext)(view);} if(e.key==='Escape'){e.preventDefault();closeSearchPanel(view);view.focus();} };
  dom.append(input);
  for (const [name,label,action] of [['prev','上一個',()=>findPrevious(view)],['next','下一個',()=>findNext(view)],['close','關閉搜尋',()=>{closeSearchPanel(view);view.focus();}]] as const) {
    const button=document.createElement('button');button.type='button';button.name=name;button.textContent=label;button.onclick=action;dom.append(button);
  }
  return {dom,top:true,mount:()=>input.focus()};
}
export type EditorHandle = { text:()=>string; undo: () => void; redo: () => void; search: () => void; jump: (position: number) => void };
export function ManuscriptEditor({ value, onChange, onSelection, handle, onSave }: { value: string; onChange: (text: string) => void; onSelection: (selection: EditorSelection) => void; handle: React.RefObject<EditorHandle | null>; onSave: () => void }) {
  const parent = useRef<HTMLDivElement>(null); const view = useRef<EditorView | null>(null);
  const callbacks = useRef({ onChange, onSelection, onSave,value }); callbacks.current = { onChange, onSelection, onSave,value };
  useEffect(() => {
    const editor = new EditorView({ parent: parent.current!, state: EditorState.create({ doc: value, extensions: [
      basicSetup, markdown(), search({ top: true, createPanel:searchPanel }), EditorView.lineWrapping,
      EditorState.phrases.of({ 'Find':'尋找', 'Replace':'替換為', 'next':'下一個', 'previous':'上一個', 'all':'全選符合項目', 'match case':'區分大小寫', 'regexp':'正規表示式', 'by word':'完整詞', 'replace':'替換', 'replace all':'全部替換', 'close':'關閉搜尋', 'Search':'搜尋', 'current match':'目前符合項目', 'replaced $ matches':'已替換 $ 個符合項目' }),
      EditorView.contentAttributes.of({ 'aria-label': '正式正文', spellcheck: 'false' }),
      keymap.of([{ key: 'Mod-s', run: () => { callbacks.current.onSave(); return true; } }]),
      EditorView.theme({ '&': { height: '100%' }, '.cm-scroller': { overflow: 'auto', fontFamily: '"Microsoft JhengHei", system-ui, sans-serif', fontSize: 'var(--writing-font-size, 17px)', lineHeight: '2' }, '.cm-content': { padding: '24px 22px' }, '.cm-gutters': { backgroundColor: '#f4f5ef', color:'#a0a792', border:'none' }, '.cm-activeLine': { backgroundColor: '#f3f5ed' }, '.cm-focused': { outline:'none' } }),
      EditorView.updateListener.of(update => {
        if (update.docChanged && !update.transactions.every(t => t.annotation(Transaction.addToHistory) === false)) callbacks.current.onChange(update.state.doc.toString());
        if (update.selectionSet || update.docChanged) { const {from,to} = update.state.selection.main; const raw=callbacks.current.value;const normalized=update.state.doc.toString();
          const rawOffset=(at:number)=>{if(raw.replace(/\r\n?/g,'\n')!==normalized)return at;let r=0,n=0;while(n<at&&r<raw.length){if(raw[r]==='\r'&&raw[r+1]==='\n')r++;r++;n++;}return r;};
          callbacks.current.onSelection({from:rawOffset(from),to:rawOffset(to),text:update.state.sliceDoc(from,to)}); }
      }),
    ] }) });
    view.current = editor;
    handle.current = { text:()=>editor.state.doc.toString(), undo: () => { undo(editor); editor.focus(); }, redo: () => { redo(editor); editor.focus(); }, search: () => { openSearchPanel(editor); }, jump: position => { const at = Math.min(callbacks.current.value.slice(0,position).replace(/\r\n?/g,'\n').length,editor.state.doc.length); editor.focus(); editor.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at,{ y:'start', yMargin:24 }) }); } };
    return () => { editor.destroy(); view.current = null; handle.current = null; };
  }, []);
  useEffect(() => { const editor = view.current; if (editor && editor.state.doc.toString() !== value) editor.dispatch({ changes: { from:0,to:editor.state.doc.length,insert:value }, annotations: Transaction.addToHistory.of(false) }); }, [value]);
  return <div className="editor-host" ref={parent}/>;
}
