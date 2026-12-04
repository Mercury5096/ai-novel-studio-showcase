export function readCandidateDraft(original:string,backup:string|null){
  if(backup===null)return {text:original,notice:''};
  let text=backup;let explicitClear=false;
  try{const record=JSON.parse(backup);if(record?.format==='ai-candidate-draft-v1'&&typeof record.text==='string'){text=record.text;explicitClear=record.explicitClear===true;}}catch{/* Legacy backups contain plain text. */}
  if(!text.trim()&&!explicitClear&&original.trim())return {text:original,notice:'偵測到異常空白備份，已從工作室恢復原始候選；正式正文未改動。'};
  return {text,notice:explicitClear&&!text.trim()?'此候選曾由作者明確清除，仍可恢復原始生成內容。':''};
}
export function encodeCandidateDraft(text:string,explicitClear=false){return JSON.stringify({format:'ai-candidate-draft-v1',text,explicitClear});}
