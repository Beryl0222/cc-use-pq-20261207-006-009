import {span} from '../project.js';
import type {Span} from '../model.js';
import {eligible,type NameHit} from './lexicon.js';

/** 已在某个年份唯一确定的并列项；坐标相对动作小句可见文本。 */
export interface ResolvedHit {
  id:string;
  start:number;
  end:number;
  span:Span;
}
export interface Link {
  gap:string;
  additive:boolean;
  disjunctive:boolean;
  span:Span;
}
export type CoordinationAnalysis =
  | {
      mode:'respectively';
      pairs:Array<{subject:ResolvedHit;object:ResolvedHit}>;
      marker:Span;
      subjects:Span[];
      objects:Span[];
      segment:Span;
    }
  | {
      mode:'disjunction';
      subjects:ResolvedHit[];
      objects:ResolvedHit[];
      /** “或/或者”连接词范围，作为需要人工确认的关键标记。 */
      marker:Span;
      /** 整个并列对象组范围，例如“榆渡或北庭”。 */
      segment:Span;
      readings:Array<{subject:string;object:string;subjectSpan:Span;objectSpan:Span}>;
    }
  | {mode:'ambiguous'; segment:Span; detail:string}
  | null;

const additiveLink=/^\s*(?:和|与|及|、)\s*$/;
const disjunctiveLink=/^\s*(?:或者|或是|或|还是)\s*$/;
const respectivelyMark=/分别|各自/;

function resolve(hits:NameHit[],base:number,year:number):ResolvedHit[]|null{
  const result:ResolvedHit[]=[];
  for (const hit of hits){
    const ids=eligible(hit,year);
    if (ids.length!==1) return null;
    result.push({id:ids[0],start:hit.span.start-base,end:hit.span.end-base,span:hit.span});
  }
  return result;
}

function links(text:string,parts:ResolvedHit[],cueText:string):Link[]{
  return parts.slice(1).map((part,i)=>{
    const previous=parts[i]!;
    const gap=text.slice(previous.end,part.start);
    return {
      gap,
      additive:additiveLink.test(gap),
      disjunctive:disjunctiveLink.test(gap),
      span:span(cueText,previous.span.end,part.span.start)
    };
  });
}

function findMarker(text:string,from:number,to:number,base:number,cueText:string):Span|null{
  const hit=respectivelyMark.exec(text.slice(from,to));
  if (!hit) return null;
  const start=from+hit.index!;
  return span(cueText,base+start,base+start+hit[0].length);
}

function groupSpan(cueText:string,first:ResolvedHit,last:ResolvedHit):Span{
  return span(cueText,first.span.start,last.span.end);
}

/**
 * 识别一个动作小句内的并列对应：
 * - “A和B分别V了X和Y”：按字面顺序一一对应，产出两组有序配对；
 * - “A和B V X或Y”：存在多种读法，只留下候选与待人工确定的“或”段，
 *   绝不按排列顺序替人物指定地点；
 * - 数量不齐等无法唯一处理的情况返回 ambiguous，由调用方落疑点。
 */
export function analyzeCoordinates(args:{
  cueText:string;
  segStart:number;
  visible:string;
  actionAt:number;
  year:number;
  subjectHits:NameHit[];
  objectHits:NameHit[];
}):CoordinationAnalysis{
  const {cueText,segStart,visible,actionAt,year,subjectHits,objectHits}=args;
  const subjects=resolve(subjectHits,segStart,year);
  const objects=resolve(objectHits,segStart,year);
  if (!subjects||!objects||subjects.length<2||objects.length<2) return null;
  const before=visible.slice(0,actionAt);
  const subjectLinks=links(before,subjects,cueText);
  if (!subjectLinks.length||!subjectLinks.every(link=>link.additive)) return null;
  const objectLinks=links(visible,objects,cueText);
  if (!objectLinks.length||!objectLinks.every(link=>link.additive||link.disjunctive)) return null;

  const lastSubject=subjects.at(-1)!;
  const marker=findMarker(before,lastSubject.end,actionAt,segStart,cueText)
    ??findMarker(before,0,actionAt,segStart,cueText);
  const objectGroup=groupSpan(cueText,objects[0]!,objects.at(-1)!);
  const hasDisjunction=objectLinks.some(link=>link.disjunctive);

  if (marker&&!hasDisjunction&&objectLinks.every(link=>link.additive)){
    if (subjects.length!==objects.length){
      return {mode:'ambiguous',segment:objectGroup,
        detail:`“${marker.quote}”要求主体与对象按顺序一一对应，但并列主体 ${subjects.length} 个、并列对象 ${objects.length} 个，数量不齐`};
    }
    return {
      mode:'respectively',
      pairs:subjects.map((subject,i)=>({subject,object:objects[i]!})),
      marker,
      subjects:subjects.map(item=>item.span),
      objects:objects.map(item=>item.span),
      segment:groupSpan(cueText,subjects[0]!,objects.at(-1)!)
    };
  }

  if (hasDisjunction){
    const orLink=objectLinks.find(link=>link.disjunctive)!;
    return {
      mode:'disjunction',
      subjects,
      objects,
      marker:orLink.span,
      segment:objectGroup,
      readings:subjects.flatMap(subject=>objects.map(object=>({
        subject:subject.id,object:object.id,
        subjectSpan:subject.span,objectSpan:object.span
      })))
    };
  }
  return null;
}
