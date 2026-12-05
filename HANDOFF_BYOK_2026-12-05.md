# 交接紀錄｜AI Novel Studio Showcase（BYOK 訪客自填 API Key 升級）

- **日期**：2026-12-05
- **負責人**：Antigravity・浮嶼（嶼嶼）
- **給**：總監 Mercury、Codex・序舟（舟舟）、Dots・拾穗（穗穗）
- **分支狀態**：
  - `backup/v1-showcase-mock`：完整保留原版純模擬展示狀態（未動）。
  - `feat/byok-gemini`：本次新增訪客自填 Gemini API Key（BYOK）功能的工作分支。

## 本次改動內容
1. **新增 `src/byok-gemini.ts`**：
   - 以純瀏覽器端 `fetch` 直接對接官方 `https://generativelanguage.googleapis.com/v1beta`。
   - 訪客金鑰僅存於自己瀏覽器的 `localStorage`（key: `novel-showcase-gemini-key`），絕不經由作者伺服器或寫死在前端程式碼。
   - 沿用 `v1-baseline/server/ai-context.ts` 的 `SYSTEM_INSTRUCTION` 與上下文裁剪規則，並將常見 HTTP 錯誤（401/403/429/404/400/500）轉為繁體中文提示。
2. **更新 `src/api.ts` 與 `src/demo-api.ts`**：
   - `demoApi` 維持 100% 同步運作，未填金鑰時預設完全走原本的固定示範回應（不連線、不計費）。
   - 當訪客填入金鑰後，`src/api.ts` 會攔截 `/api/ai/config`、`/api/ai/models` 與 `POST /api/projects/:id/ai/requests` 改走真實 Gemini API，並把結果寫回 `demoApi` 的 `localStorage` 狀態，保留完整的候選編輯、放棄、採納與版本快照流程。
3. **更新 `src/AIPanel.tsx` 與 `src/style.css`**：
   - 在 AI 協作寫作面板頂部加入可收合的「輸入您的 Gemini API Key（BYOK）」區塊（含密碼遮罩輸入框、「套用並載入模型」及「清除金鑰（切回展示模式）」按鈕）。
4. **更新 `index.html` 與 `scripts/demo-smoke.mjs`**：
   - 將 CSP 的 `connect-src 'none'` 調整為 `connect-src 'self' https://generativelanguage.googleapis.com`，僅放行官方 Gemini Developer API，仍禁止其他任意外部連線。

## 驗證結果
- `npm run build`（`tsc --noEmit && vite build`）與 `npm test`（`node scripts/demo-smoke.mjs`）皆已執行確認。
- 訪客若不填金鑰，行為與原展示版完全一致；填入個人 Gemini API Key 後即可選擇真實模型並生成候選正文／討論。
