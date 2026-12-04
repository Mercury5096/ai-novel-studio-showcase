import type { ContinuationMode } from './chapters.ts';
export const operationLabels={continue:'續寫',rewrite:'重寫選取內容',chapter:'替換指定章節',expand:'擴寫選取內容',shorten:'精簡選取內容',tone:'調整選取文風',dialogue:'修改選取對話',brainstorm:'討論劇情',continuity:'檢查前後一致性'} as const;
export type Operation=keyof typeof operationLabels;
export type AIInput={id:string;prompt:string;model:string;operation:Operation;revision:number;from:number;to:number;temperature:number;maxOutputTokens:number;continuationMode?:ContinuationMode;chapterTitle?:string;chapterAt?:number;sourceCandidateId?:string;sourceCandidateRevision?:number;candidateAction?:'revise'|'regenerate'};
export type AIUsage={input:number|null;output:number|null;total:number|null;thinking:number|null};
export const unknownUsage:AIUsage={input:null,output:null,total:null,thinking:null};
export type Candidate={id:string;requestId:string;content:string;status:'pending'|'accepted'|'rejected'|'superseded';acceptedContent:string|null;editedContent:string;editRevision:number;supersededBy:string|null};
export type ContextInfo={manuscriptStart:number;manuscriptEnd:number;manuscriptTotal:number;warnings:string[];recentMessages:number;characters:number;bibleRevision:number};
export type AIRequest=AIInput&{projectId:string;status:'running'|'completed'|'failed'|'cancelled'|'interrupted';response:string;error:string;usage:AIUsage;context:ContextInfo;isMock:boolean;createdAt:string;finishedAt:string|null;originalText:string;candidate:Candidate|null};
export type AIModel={id:string;name:string;inputTokenLimit?:number;outputTokenLimit?:number};
export type AIConfig={mode:'gemini'|'mock';configured:boolean;defaultModel:string;provider:'Gemini Developer API'};
export type EditorSelection={from:number;to:number;text:string};
export const emptySelection:EditorSelection={from:0,to:0,text:''};
export function isDiscussion(operation:Operation){return operation==='brainstorm'||operation==='continuity';}
