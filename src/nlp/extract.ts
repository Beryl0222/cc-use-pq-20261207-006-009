import type {Alert,Candidate,ClaimKind,Cue,Piece,Scene,Span,Work,Coordination} from '../model.js';
import {digest} from '../fingerprint.js';
import {actionSegments,fold,mask,negationSpan,predicates,segment,viewpoint,warn,type Clause} from './discourse.js';
import {dates,eligible,lexicon,names,type NameHit} from './lexicon.js';
import {analyzeCoordinates} from './coordination.js';

const objects={appointment:'office',presence:'place',use:'object'} as const;
interface Context {
  year:number|null;
  yearEvidence:Piece|null;
  subject:string|null;
  subjectEvidence:Piece|null;
}
function piece(scene:Scene,cue:Cue,span:Span):Piece{
  return {id:[scene.id,cue.id,span.start,span.end].join('/'),scene:scene.id,cue:cue.id,span};
}
function choice(values:NameHit[],on:number){
  const options=values.flatMap(hit=>eligible(hit,on).map(id=>({id,span:hit.span})));
  return new Set(options.map(x=>x.id)).size===1?options.at(-1)!:null;
}

interface CandidateSeed {
  scene:Scene;
  cue:Cue;
  clause:Clause;
  actionSpan:Span;
  action:{kind:ClaimKind;span:Span};
  year:number;
  yearEvidence:Piece|null;
  subject:string;
  subjectEvidence:Piece;
  object:string;
  objectEvidence:Piece;
  view:Candidate['view'];
  negation:Span|null;
  coordination?:Coordination;
  provisional?:boolean;
}
function makeCandidate(seed:CandidateSeed):Candidate{
  const ref=piece(seed.scene,seed.cue,seed.clause.span);
  const body={
    ...ref,
    actionSpan:seed.actionSpan,
    kind:seed.action.kind,
    subject:seed.subject,
    object:seed.object,
    year:seed.year,
    view:seed.view,
    yearEvidence:seed.yearEvidence,
    subjectEvidence:seed.subjectEvidence,
    objectEvidence:seed.objectEvidence,
    predicate:seed.action.span,
    negation:seed.negation,
    ...(seed.coordination?{coordination:seed.coordination}:{}),
    ...(seed.provisional?{provisional:true}:{}),
    audience:seed.scene.style,
    speaker:seed.cue.speaker
  };
  return {...body,id:digest(body).slice(0,30)};
}

function classifyClause(scene:Scene,cue:Cue,clause:Clause,ctx:Context,index:ReturnType<typeof lexicon>,work:Work){
  const output:Candidate[]=[];
  const alerts:Alert[]=[];
  const add=(kind:Alert['kind'],detail:string,part:Span=clause.span)=>alerts.push(warn(scene,cue,part,kind,detail));
  if (clause.malformed){
    add('unclosed-delimiter','引号或括号边界有误');
    ctx.subject=null;
    ctx.subjectEvidence=null;
    return {output,alerts};
  }
  const visible=mask(cue.text,clause);
  const seen=dates(cue,visible,clause.span.start,work.years);
  if (seen.length){
    const values=new Set(seen.map(r=>r.value));
    ctx.year=values.size===1?seen[0].value:null;
    ctx.yearEvidence=ctx.year===null?null:piece(scene,cue,seen[0].span);
  }
  if (scene.style==='explanation'&&clause.nested.some(area=>predicates(cue,{...clause,span:area},fold(area.quote)).length)){
    add('unparsed-relation','内层引文出现历史关系，不能替代对引文中陈述的核对');
  }
  for (const seg of actionSegments(cue.text,clause)){
    const nestedHere=clause.nested.filter(area=>area.start>=seg.start&&area.end<=seg.end);
    const segClause:Clause={span:seg,separator:clause.separator,nested:nestedHere,malformed:false};
    const segVisible=mask(cue.text,segClause);
    const hits=predicates(cue,segClause,segVisible);
    if (!hits.length) continue;
    if (hits.length>1){
      add('mixed-predicate','同一段落包含多条关系，需要确认各动作的范围');
      continue;
    }
    const action=hits[0]!;
    const before=segVisible.slice(0,action.at);
    const after=segVisible.slice(action.end);
    const view=viewpoint(scene,cue,segVisible,before,clause.separator);
    if (ctx.year===null){
      add('unknown-year','这句没有可以采用的具体年份');
      continue;
    }
    const negation=negationSpan(before,seg.start);
    const subjectHits=names(index,cue,seg.start,before,'person');
    const objectKind=objects[action.kind];
    const objectHits=names(index,cue,seg.start+action.end,after,objectKind);
    const coord=analyzeCoordinates({
      cueText:cue.text,segStart:seg.start,visible:segVisible,actionAt:action.at,
      year:ctx.year,subjectHits,objectHits
    });

    if (coord?.mode==='respectively'){
      coord.pairs.forEach((pair,i)=>{
        const tag:Coordination={
          mode:'respectively',index:i,count:coord.pairs.length,segment:coord.segment,marker:coord.marker,
          subjects:coord.subjects,objects:coord.objects
        };
        output.push(makeCandidate({
          scene,cue,clause,actionSpan:seg,action:{kind:action.kind,span:action.span},
          year:ctx.year!,yearEvidence:ctx.yearEvidence,
          subject:pair.subject.id,subjectEvidence:piece(scene,cue,pair.subject.span),
          object:pair.object.id,objectEvidence:piece(scene,cue,pair.object.span),
          view,negation,coordination:tag
        }));
      });
      ctx.subject=coord.pairs[0]!.subject.id;
      ctx.subjectEvidence=piece(scene,cue,coord.pairs[0]!.subject.span);
      continue;
    }

    if (coord?.mode==='disjunction'){
      coord.readings.forEach((reading,i)=>{
        const tag:Coordination={
          mode:'disjunction',index:i,count:coord.readings.length,segment:coord.segment,marker:coord.marker,
          subjects:coord.subjects.map(item=>item.span),objects:coord.objects.map(item=>item.span)
        };
        output.push(makeCandidate({
          scene,cue,clause,actionSpan:seg,action:{kind:action.kind,span:action.span},
          year:ctx.year!,yearEvidence:ctx.yearEvidence,
          subject:reading.subject,subjectEvidence:piece(scene,cue,reading.subjectSpan),
          object:reading.object,objectEvidence:piece(scene,cue,reading.objectSpan),
          view,negation,coordination:tag,provisional:true
        }));
      });
      const alert=warn(scene,cue,coord.segment,'coordinate-ambiguity',
        '并列主体与“或”选地点存在多种对应读法，不能按排列顺序认定；已列出可核查候选，需人工确定对应段落');
      alerts.push({...alert,readings:coord.readings});
      ctx.subject=coord.subjects[0]!.id;
      ctx.subjectEvidence=piece(scene,cue,coord.subjects[0]!.span);
      continue;
    }

    if (coord?.mode==='ambiguous'){
      add('coordinate-ambiguity',coord.detail,coord.segment);
      continue;
    }

    const person=choice(subjectHits,ctx.year);
    if (person){
      ctx.subject=person.id;
      ctx.subjectEvidence=piece(scene,cue,person.span);
    } else if (subjectHits.length){
      ctx.subject=null;
      ctx.subjectEvidence=null;
    }
    // 该小句没有出现任何已登记人名时，视为后半句省略主语：
    // 沿用同一字幕上一动作的主体，但其原文依据仍指向上一处人名坐标。
    if (!ctx.subject||!ctx.subjectEvidence){
      add('ambiguous-subject','关系发出者缺失或有多个可行人物');
      continue;
    }
    const place=choice(objectHits,ctx.year);
    if (!place){
      add('ambiguous-object','关系对应的官职、物品或地点无法唯一判定');
      continue;
    }
    output.push(makeCandidate({
      scene,cue,clause,actionSpan:seg,action:{kind:action.kind,span:action.span},
      year:ctx.year,yearEvidence:ctx.yearEvidence,
      subject:ctx.subject,subjectEvidence:ctx.subjectEvidence,
      object:place.id,objectEvidence:piece(scene,cue,place.span),
      view,negation
    }));
  }
  return {output,alerts};
}

export function extract(work:Work){
  const index=lexicon(work.entities);
  const assertions:Candidate[]=[];
  const alerts:Alert[]=[];
  for (const scene of work.scenes){
    for (const cue of scene.cues){
      const ctx:Context={year:scene.anchorYear,yearEvidence:null,subject:null,subjectEvidence:null};
      for (const clause of segment(cue.text)){
        const r=classifyClause(scene,cue,clause,ctx,index,work);
        assertions.push(...r.output);
        alerts.push(...r.alerts);
      }
    }
  }
  return {assertions,alerts};
}
