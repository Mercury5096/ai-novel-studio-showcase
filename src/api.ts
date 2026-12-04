import { demoApi } from './demo-api.ts';
export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
export async function api<T>(path:string,method='GET',input?:unknown,_timeout=15000):Promise<T>{return demoApi(path,method,input) as T;}
export function downloadText(filename: string, text: string, type = 'text/markdown;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement('a');
  a.href = url; a.download = filename.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').slice(0, 160); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
