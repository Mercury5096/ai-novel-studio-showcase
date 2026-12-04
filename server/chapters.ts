export function chapters(text:string){
  const result:{label:string;at:number;level:number}[]=[];let offset=0;let fence='';let length=0;
  for(const raw of text.split('\n')){
    const line=raw.endsWith('\r')?raw.slice(0,-1):raw;
    const marker=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if(marker){if(!fence){fence=marker[1][0];length=marker[1].length;}else if(marker[1][0]===fence&&marker[1].length>=length&&!marker[2].trim())fence='';}
    else if(!fence){const m=line.match(/^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/);if(m)result.push({label:m[2],at:offset,level:m[1].length});}
    offset+=raw.length+1;
  }
  return result;
}
function cleanLabel(label:string){return label.replace(/^(\*\*|__)(.*)\1$/,'$2');}
function primaryChapters(text:string){
  const headings=chapters(text).map(h=>({...h,label:cleanLabel(h.label)}));
  const explicit=headings.filter(h=>/^第.+[章回]/.test(h.label));
  if(explicit.length)return explicit;
  const numbered=headings.filter(h=>/^[一二三四五六七八九十百千零〇兩0-9]+[、．.：:]/.test(h.label));
  if(numbered.length)return numbered;
  // A book title and volume headings are boundaries, not replacement chapters.
  const eligible=headings.filter(h=>!/^第.+[卷部]/.test(h.label));
  const level=eligible.some(h=>h.level===2)?2:Math.min(...eligible.map(h=>h.level),6);
  return eligible.filter(h=>h.level===level);
}
export function chapterTargets(text:string){
  const headings=chapters(text);const primary=primaryChapters(text);const chapterOffsets=new Set(primary.map(c=>c.at));return primary.map(h=>{
    const lineEnd=text.indexOf('\n',h.at);let from=lineEnd<0?text.length:lineEnd+1;
    while(from<text.length){const end=text.indexOf('\n',from);const line=text.slice(from,end<0?text.length:end);if(line.trim())break;from=end<0?text.length:end+1;}
    const next=headings.find(other=>other.at>h.at&&(other.level<=h.level||chapterOffsets.has(other.at)));
    const to=next?.at??text.length;
    return {...h,from:Math.min(from,to),to};
  });
}
export function chapterReplacement(text:string,at:number,from:number,to:number,body:string){
  const target=chapterTargets(text).find(c=>c.at===at);
  if(!target||target.from!==from||target.to!==to)throw new Error('指定章節與替換範圍不一致，請重新選擇章節。');
  if(chapters(body).some(h=>h.level<=target.level))throw new Error('章節標題會保留，候選只能包含本章正文及較低層級的節標題。');
  return body.replace(/\s+$/,'')+(to<text.length?'\n\n':'');
}
export type ContinuationMode='current'|'next'|'position';
export function continuationTarget(text:string,position:number,mode:ContinuationMode){
  const primary=primaryChapters(text);
  const current=primary.filter(h=>h.at<=position).at(-1)??primary[0];
  const from=mode==='position'?position:mode==='next'?text.length:primary.find(h=>h.at>(current?.at??position))?.at??text.length;
  return {from,to:from};
}
export function continuationText(text:string,from:number,body:string,mode?:ContinuationMode,title?:string){
  if(!mode)return body; // Older candidates retain their original insertion semantics.
  if(mode==='current'&&chapters(body).length)throw new Error('接續目前章節不可包含 Markdown 標題；請先移除候選中的標題，或重新選擇新增下一章。');
  let insertion=body;
  if(mode==='next'){
    const level=primaryChapters(text).at(-1)?.level??2;
    if(chapters(body).length)throw new Error('新增下一章的標題由「新章標題」建立；請移除候選正文中的 Markdown 標題，避免重複章節。');
    insertion='#'.repeat(level)+' '+title+'\n\n'+body;
  }
  return (from>0&&!text.slice(0,from).endsWith('\n\n')?'\n\n':'')+insertion+(from<text.length&&!insertion.endsWith('\n\n')?'\n\n':'');
}

export function insertionDescription(text:string,from:number){
  const headings=chapters(text);const prior=headings.filter(h=>h.at<from).at(-1);const next=headings.find(h=>h.at>=from);
  if(from===text.length)return '全文末尾'+(prior?'（'+prior.label+'之後）':'');
  if(next?.at===from)return (prior?'「'+prior.label+'」結尾，':'')+'「'+next.label+'」標題之前';
  return (prior?'「'+prior.label+'」內':'正文中')+'的指定位置'+(next?'；後方章節為「'+next.label+'」':'');
}
