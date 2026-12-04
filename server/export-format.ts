import { chapters } from './chapters.ts';
import { fromMarkdown } from 'mdast-util-from-markdown';

export type FormatOptions = { lineEndings:boolean; blankLines:boolean; chapterHeadings:boolean; firstLineIndent?:boolean };
export const defaultFormatOptions:FormatOptions={lineEndings:true,blankLines:true,chapterHeadings:true,firstLineIndent:false};

function indentParagraphs(text:string){
  const edits:{at:number;length:number}[]=[];
  for(const node of fromMarkdown(text).children){
    if(node.type!=='paragraph'||node.position?.start.offset===undefined)continue;
    const at=text.lastIndexOf('\n',node.position.start.offset-1)+1;
    const end=node.position.end.offset??text.length;
    // Pipe tables are not part of CommonMark; leave possible table blocks intact too.
    if(text.slice(at,end).includes('|'))continue;
    const prefix=text.slice(at).match(/^[ \t\u3000]*/)![0];
    if(prefix!=='　　')edits.push({at,length:prefix.length});
  }
  for(const edit of [...edits].reverse())text=text.slice(0,edit.at)+'　　'+text.slice(edit.at+edit.length);
  return {text,count:edits.length};
}

// Work only on an export copy. Prose, punctuation and Markdown hard breaks stay intact; indentation is opt-in.
export function formatForExport(content:string,options:FormatOptions=defaultFormatOptions){
  const lines=content.split('\n');const output:string[]=[];
  let fence='',fenceLength=0,blankRun=0;
  const changes={lineEndings:0,blankLines:0,chapterHeadings:0,paragraphIndent:0};
  for(const raw of lines){
    const cr=raw.endsWith('\r');let line=cr?raw.slice(0,-1):raw;
    const marker=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    const protectedLine=!!fence||!!marker;
    if(marker){if(!fence){fence=marker[1][0];fenceLength=marker[1].length;}else if(marker[1][0]===fence&&marker[1].length>=fenceLength&&!marker[2].trim())fence='';}
    if(options.lineEndings&&cr)changes.lineEndings++;
    if(!protectedLine){
      // Explicit Chinese chapter headings only; do not guess titles from prose or renumber chapters.
      const heading=line.match(/^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/);
      const label=heading?.[1].replace(/^(\*\*|__)(.*)\1$/,'$2');
      if(options.chapterHeadings&&label&&/^第[零〇一二三四五六七八九十百千萬两兩壹貳參肆伍陸柒捌玖拾佰仟0-9０-９]+[章回](?:\s|[：:、.．·—-]|$)/u.test(label)){
        const normalized='## '+label;if(line!==normalized){line=normalized;changes.chapterHeadings++;}
      }
      if(line==='')blankRun++;else blankRun=0;
      if(options.blankLines&&blankRun>1){changes.blankLines++;continue;}
    }else blankRun=0;
    output.push(line+(cr&&!options.lineEndings?'\r':''));
  }
  const formatted=output.join('\n');const indented=options.firstLineIndent?indentParagraphs(formatted):{text:formatted,count:0};
  const text=indented.text;changes.paragraphIndent=indented.count;
  const headings=chapters(text);const seen=new Set<string>();const duplicates=new Set<string>();
  for(const h of headings){const label=h.label.replace(/^(\*\*|__)(.*)\1$/,'$2');if(seen.has(label))duplicates.add(label);seen.add(label);}
  const warnings:string[]=[];
  if(!headings.length)warnings.push('未辨識到 Markdown 章節標題，未自動猜測或新增章節。');
  if(duplicates.size)warnings.push('發現重複標題：'+[...duplicates].join('、')+'。請核對；未自動改名或刪除。');
  if(fence)warnings.push('有未閉合的程式碼區塊，區塊內容未整理，請核對 Markdown 標記。');
  return {text,changes,warnings};
}
