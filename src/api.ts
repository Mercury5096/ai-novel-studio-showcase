import {
  fetchByokModels,
  generateByokResponse,
  getStoredApiKey,
} from './byok-gemini.ts';
import { demoApi } from './demo-api.ts';
import type { AIInput } from '../server/ai-types.ts';
import type { Project } from '../server/types.ts';
import type { Writing } from '../server/writing-types.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(
  path: string,
  method = 'GET',
  input?: unknown,
  _timeout = 15000,
): Promise<T> {
  const apiKey = getStoredApiKey();
  const url = new URL(path, 'https://demo.invalid');
  const pathname = url.pathname;

  if (apiKey) {
    if (pathname === '/api/ai/config') {
      return {
        mode: 'gemini',
        configured: true,
        defaultModel: 'gemini-2.5-flash',
        provider: 'Gemini API（訪客自填金鑰）',
      } as T;
    }

    if (pathname === '/api/ai/models') {
      const models = await fetchByokModels(apiKey);
      return { models } as T;
    }

    const reqMatch = pathname.match(/^\/api\/projects\/([^/]+)\/ai\/requests$/);
    if (reqMatch && method === 'POST') {
      const projectId = reqMatch[1];
      const aiInput = input as AIInput;
      const { project } = demoApi(`/api/projects/${projectId}`, 'GET', undefined) as {
        project: Project;
      };
      const writing = demoApi(
        `/api/projects/${projectId}/writing`,
        'GET',
        undefined,
      ) as Writing;
      const generated = await generateByokResponse(
        apiKey,
        project,
        writing,
        aiInput,
      );
      return demoApi(path, method, {
        ...aiInput,
        _byokResponse: generated.text,
        _byokUsage: generated.usage,
        _byokContext: generated.contextInfo,
      }) as T;
    }
  }

  return demoApi(path, method, input) as T;
}

export function downloadText(
  filename: string,
  text: string,
  type = 'text/markdown;charset=utf-8',
) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .slice(0, 160);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
