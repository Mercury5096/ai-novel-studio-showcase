import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
export function Modal({ title, onClose, children, wide = false }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const previous = document.activeElement as HTMLElement | null; ref.current?.showModal(); return () => previous?.focus(); }, []);
  return <dialog className={wide ? 'wide-dialog' : ''} ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} aria-labelledby="modal-title"><div className="modal-heading"><h2 id="modal-title">{title}</h2><button className="close" aria-label="關閉視窗" onClick={onClose}>×</button></div>{children}</dialog>;
}
export function MarkdownPreview({ text }: { text: string }) {
  return <div className="markdown-preview"><ReactMarkdown skipHtml components={{ img: ({ alt }) => <span className="image-placeholder">[圖片：{alt || '未載入'}]</span>, a: ({ children }) => <span>{children}</span> }}>{text}</ReactMarkdown></div>;
}
