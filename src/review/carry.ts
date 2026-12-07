import type {Candidate,Check,Desk,Review} from '../model.js';
import {reviewed} from './desk.js';
import {checkIdentity} from './match.js';

/**
 * 字幕局部修订后的签认携带：
 * - 按“场景/字幕/关系类别/主体/对象/年份”找到新旧版本中的同一条对应动作；
 * - 动作的字面范围、立场（肯/否）与出处引文都未变时，把初核/复核签认
 *   重新绑定到新断言指纹后保留；
 * - 局部否定或动作范围改变导致字面签名失效时，该对应动作回到待核，
 *   旧签认只留在报告里供审核台追溯，不写入新台账；
 * - 关系消失或出现多个候选时分别报告 removed / ambiguous。
 */
export interface CarryEntry {
  key:string;
  from:string;
  to:string;
  roles:Array<Review['role']>;
  reviewers:string[];
}
export interface ReopenedEntry {
  key:string;
  oldAssertion:string;
  newAssertion:string|null;
  reason:'polarity-changed'|'scope-changed'|'evidence-changed'|'ambiguous';
  previousReviews:Review[];
}
export interface RemovedEntry {
  key:string;
  oldAssertion:string;
  reviews:Review[];
}
export interface CarryReport {
  before:string;
  after:string;
  carried:CarryEntry[];
  reopened:ReopenedEntry[];
  removed:RemovedEntry[];
  reviewsCarried:number;
}
export interface CarryResult {
  desk:Desk;
  report:CarryReport;
}

function binding(a:Candidate){
  return [a.scene,a.cue,a.kind,a.subject,a.object,a.year].join('/');
}
function actionText(a:Candidate){
  // 用“动作自身小句范围”而不是整句范围：同一句中修改一个动作的局部否定，
  // 不应让其余动作的字面签名失效。
  const scope=a.actionSpan?.quote??a.span.quote;
  return [
    a.kind,a.subject,a.object,a.year,a.view,
    scope,a.predicate.quote,
    a.subjectEvidence.span.quote,a.objectEvidence.span.quote,
    a.yearEvidence?.span.quote??'',a.negation?.quote??'',
    a.coordination?JSON.stringify(a.coordination):''
  ].join('\u0001');
}
function evidenceText(check:Check){
  return [...check.support,...check.contrary,...check.background]
    .map(row=>[row.document,row.id,row.polarity,row.year,row.span.quote].join('@'))
    .sort()
    .join('\u0001');
}

export function carryReviews(before:Desk,after:Desk):CarryResult{
  const oldChecks=new Map(before.checks.map(check=>[check.assertion.id,check]));
  const newByBinding=new Map<string,Check[]>();
  for (const check of after.checks){
    const key=binding(check.assertion);
    const list=newByBinding.get(key)??[];
    list.push(check);
    newByBinding.set(key,list);
  }
  const oldReviews=new Map<string,Review[]>();
  for (const review of before.reviews){
    const list=oldReviews.get(review.assertion)??[];
    list.push(review);
    oldReviews.set(review.assertion,list);
  }

  const carried:Review[]=[];
  const carriedReport:CarryEntry[]=[];
  const reopened:ReopenedEntry[]=[];
  const removed:RemovedEntry[]=[];

  for (const [oldId,reviews] of oldReviews){
    const oldCheck=oldChecks.get(oldId);
    if (!oldCheck) continue;
    const key=binding(oldCheck.assertion);
    const counterparts=newByBinding.get(key)??[];
    if (counterparts.length!==1){
      if (counterparts.length===0){
        removed.push({key,oldAssertion:oldId,reviews});
      } else {
        reopened.push({key,oldAssertion:oldId,newAssertion:null,reason:'ambiguous',previousReviews:reviews});
      }
      continue;
    }
    const next=counterparts[0]!;
    const sameText=actionText(oldCheck.assertion)===actionText(next.assertion);
    const sameEvidence=evidenceText(oldCheck)===evidenceText(next);
    if (sameText&&sameEvidence){
      const fingerprint=checkIdentity(after.work,next);
      for (const review of reviews){
        carried.push({...review,assertion:next.assertion.id,fingerprint});
      }
      carriedReport.push({
        key,from:oldId,to:next.assertion.id,
        roles:reviews.map(review=>review.role),
        reviewers:reviews.map(review=>review.reviewer)
      });
      continue;
    }
    const reason:ReopenedEntry['reason'] =
      oldCheck.assertion.view!==next.assertion.view?'polarity-changed':
      sameText?'evidence-changed':'scope-changed';
    reopened.push({key,oldAssertion:oldId,newAssertion:next.assertion.id,reason,previousReviews:reviews});
  }

  const desk=carried.length?reviewed(after,carried):after;
  const report:CarryReport={
    before:before.fingerprint,
    after:after.fingerprint,
    carried:carriedReport,
    reopened,
    removed,
    reviewsCarried:carried.length
  };
  return {desk,report};
}
