import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Work} from '../src/model.js';
import {assignments,prepare,readDesk,reviewed} from '../src/review/desk.js';
import {carryReviews} from '../src/review/carry.js';
import {publication} from '../src/edition/publish.js';
import {auditScene} from '../src/review/impact.js';
import {decisions} from './fixture.js';

const root=join(dirname(fileURLToPath(import.meta.url)),'..','..');
const loadExample=(relative:string):Work=>JSON.parse(readFileSync(join(root,relative),'utf8'));
const patterns=loadExample('examples/patterns.json');
const workV1=loadExample('examples/propagation/work-v1.json');
const workV2=loadExample('examples/propagation/work-v2.json');

const cueChecks=(desk:ReturnType<typeof prepare>,cue:string)=>
  desk.checks.filter(row=>row.assertion.cue===cue);

test('混合肯否：三个动作各有原文范围，否定只约束“使用”动作，省略主语沿用阮岑依据',()=>{
  const desk=prepare(patterns);
  const rows=cueChecks(desk,'mixed-clip');
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(row=>[row.assertion.kind,row.assertion.subject,row.assertion.object,row.assertion.view]),[
    ['appointment','ruan','office','asserted'],
    ['presence','ruan','ferry','asserted'],
    ['use','ruan','rod','negated']
  ]);
  assert.deepEqual(rows.map(row=>row.assertion.actionSpan!.quote),
    ['阮岑担任校历使','到访了榆渡','但未使用青纹筹']);
  const text=patterns.scenes[0]!.cues[0]!.text;
  const negated=rows[2]!.assertion;
  assert.equal(negated.negation?.quote,'未');
  assert.equal(negated.negation?.start,text.indexOf('未'));
  assert.equal(negated.negation?.end,text.indexOf('未')+1);
  assert.equal(rows[2]!.state,'nonassertion');
  // 后两个小句省略人名，主体证据仍指回第一处“阮岑”的原坐标
  for (const row of rows.slice(1)){
    assert.equal(row.assertion.subject, 'ruan');
    assert.equal(row.assertion.subjectEvidence.span.quote,'阮岑');
    assert.equal(row.assertion.subjectEvidence.span.start,0);
    assert.equal(row.assertion.subjectEvidence.cue,'mixed-clip');
  }
  assert.equal(desk.alerts.filter(alert=>alert.cue==='mixed-clip').length,0);
});

test('分别一一对应：阮岑→榆渡、阮峤→北庭按明确顺序配对并保留各自坐标',()=>{
  const desk=prepare(patterns);
  const rows=cueChecks(desk,'resp-clip');
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(row=>[row.assertion.subject,row.assertion.object]),
    [['ruan','ferry'],['qiao','beiting']]);
  const [first,second]=rows.map(row=>row.assertion);
  assert.equal(first.coordination?.mode,'respectively');
  assert.equal(first.coordination?.index,0);
  assert.equal(first.coordination?.count,2);
  assert.equal(first.coordination?.marker?.quote,'分别');
  assert.equal(first.subjectEvidence.span.quote,'阮岑');
  assert.equal(first.objectEvidence.span.quote,'榆渡');
  assert.equal(second.coordination?.index,1);
  assert.equal(second.subjectEvidence.span.quote,'阮峤');
  assert.equal(second.objectEvidence.span.quote,'北庭');
  assert.equal(desk.alerts.filter(alert=>alert.cue==='resp-clip').length,0);
  // 两条配对都能在拟造史料中找到同年一手支持
  assert.deepEqual(rows.map(row=>row.state),['matched','matched']);
});

test('或选地点：留下四种可核查候选和“榆渡或北庭”疑点，不按排列顺序认定',()=>{
  const desk=prepare(patterns);
  const rows=cueChecks(desk,'or-clip');
  assert.equal(rows.length,4);
  const pairs=new Set(rows.map(row=>`${row.assertion.subject}>${row.assertion.object}`));
  assert.deepEqual([...pairs].sort(),['qiao>beiting','qiao>ferry','ruan>beiting','ruan>ferry']);
  assert.ok(rows.every(row=>row.assertion.coordination?.mode==='disjunction'&&
    row.assertion.provisional===true));
  // 顺序对齐与交叉读法都在候选中，系统没有替人工选定
  assert.ok(pairs.has('ruan>beiting')&&pairs.has('qiao>ferry'));
  const alert=desk.alerts.find(item=>item.cue==='or-clip')!;
  assert.equal(alert.kind,'coordinate-ambiguity');
  assert.equal(alert.span.quote,'榆渡或北庭');
  assert.equal(alert.readings?.length,4);
  assert.deepEqual(alert.readings?.map(r=>`${r.subject}>${r.object}`).sort(),
    ['qiao>beiting','qiao>ferry','ruan>beiting','ruan>ferry']);
  // 疑点未人工确定前，该字幕阻止整条科普说明发布
  const publicationCut=publication(desk,{release:'patterns-block',mode:'companion'});
  assert.ok(publicationCut.rejected.some(row=>row.cue==='or-clip'));
});

test('动作跨标点：分号与逗号后的省略动作沿用同一字幕上一主体的原文依据',()=>{
  const desk=prepare(patterns);
  const rows=cueChecks(desk,'cross-clip');
  assert.equal(rows.length,3);
  assert.deepEqual(rows.map(row=>row.assertion.kind),['appointment','presence','use']);
  assert.deepEqual(rows.map(row=>row.assertion.actionSpan!.quote),
    ['阮岑担任校历使','次年到访榆渡','随后使用青纹筹']);
  assert.ok(rows.every(row=>row.assertion.subject==='ruan'));
  assert.ok(rows.every(row=>row.assertion.subjectEvidence.span.start===0&&
    row.assertion.subjectEvidence.span.quote==='阮岑'));
  assert.equal(desk.alerts.filter(alert=>alert.cue==='cross-clip').length,0);
});

test('局部否定修改后：变更动作的两级签认回到待核，未变动作保留原签认并可回看',()=>{
  const before=prepare(workV1);
  const beforeRows=assignments(before);
  assert.equal(beforeRows.length,3);
  const signed=reviewed(before,beforeRows.flatMap(row=>decisions(row)));
  assert.equal(assignments(signed).filter(row=>row.stage==='cleared').length,3);
  const editionV1=publication(signed,{release:'prop-v1',mode:'companion'});
  const cueV1=editionV1.chapters.find(chapter=>chapter.scene==='main')!.cues[0]!;
  assert.equal(cueV1.claims.length,3);
  assert.deepEqual(editionV1.rejected,[]);

  const after=prepare(workV2);
  const carried=carryReviews(signed,after);
  assert.equal(carried.report.carried.length,2);
  assert.deepEqual(carried.report.carried.map(entry=>entry.key.split('/').slice(2,5).join('/')),
    ['appointment/ruan/office','presence/ruan/ferry']);
  assert.equal(carried.report.reopened.length,1);
  const reopened=carried.report.reopened[0]!;
  assert.equal(reopened.reason,'polarity-changed');
  assert.equal(reopened.newAssertion,
    cueChecks(after,'clip').find(row=>row.assertion.view==='negated')!.assertion.id);
  assert.equal(reopened.previousReviews.length,2);
  assert.equal(carried.desk.reviews.length,4);

  // 携带后的台账可按完整性规则重读
  assert.deepEqual(readDesk(carried.desk),carried.desk);

  const rows=assignments(carried.desk);
  const stageByAction=new Map(rows.map(row=>[row.check.assertion.actionSpan!.quote,row.stage]));
  assert.equal(stageByAction.get('阮岑担任校历使'),'cleared');
  assert.equal(stageByAction.get('到访了榆渡'),'cleared');
  const negatedRow=rows.find(row=>row.check.assertion.actionSpan!.quote==='但未使用青纹筹')!;
  assert.equal(negatedRow.stage,'not-a-claim');
  assert.equal(negatedRow.records.length,0);

  const appointment=rows.find(row=>row.check.assertion.actionSpan!.quote==='阮岑担任校历使')!;
  assert.deepEqual(appointment.records.map(review=>[review.role,review.reviewer]).sort(),
    [['advisor','second'],['researcher','first']]);
  const sceneView=auditScene(carried.desk,{scene:'main'});
  const clipView=sceneView.result[0]!;
  assert.equal(clipView.claims.find(claim=>claim.actionSpan.quote==='阮岑担任校历使')?.review.length,2);
  assert.equal(clipView.claims.find(claim=>claim.actionSpan.quote==='但未使用青纹筹')?.review.length,0);

  // 新版说明只携带两条仍有效的正面关系；被否定的旧“使用”签认不再进入事实
  const editionV2=publication(carried.desk,{release:'prop-v2',mode:'companion'});
  const cueV2=editionV2.chapters.find(chapter=>chapter.scene==='main')!.cues[0]!;
  assert.equal(cueV2.claims.length,2);
  assert.ok(!cueV2.claims.some(claim=>claim.id===reopened.newAssertion));
  assert.deepEqual(editionV2.rejected,[]);
  assert.match(cueV2.text,/但未使用青纹筹/);
});

test('同句中任一正面动作未核对，整条字幕被阻止成为完整科普说明',()=>{
  const desk=prepare(workV1);
  const rows=assignments(desk);
  // 只给前两个动作走完初核+复核，第三个“使用了青纹筹”保持待核
  const partial=reviewed(desk,rows.slice(0,2).flatMap(row=>decisions(row)));
  const cut=publication(partial,{release:'partial',mode:'companion'});
  assert.deepEqual(cut.rejected,[{scene:'main',cue:'clip'}]);
  assert.ok(cut.issues.some(issue=>issue.cue==='clip'&&
    issue.id===rows[2]!.check.assertion.id&&issue.reason==='needs-research'));
  const view=auditScene(partial,{scene:'main'}).result[0]!;
  assert.equal(view.blocking,true);
  const byAction=new Map(view.claims.map(claim=>[claim.actionSpan.quote,claim]));
  assert.equal(byAction.get('阮岑担任校历使')?.decision,'cleared');
  assert.equal(byAction.get('到访了榆渡')?.decision,'cleared');
  assert.equal(byAction.get('使用了青纹筹')?.decision,'needs-research');
  assert.equal(byAction.get('阮岑担任校历使')?.review.length,2);

  // 补齐最后一个动作的两级签认后，同一条说明恢复完整发布
  const complete=reviewed(desk,rows.flatMap(row=>decisions(row)));
  const full=publication(complete,{release:'complete',mode:'companion'});
  assert.deepEqual(full.rejected,[]);
  assert.equal(full.chapters[0]!.cues[0]!.claims.length,3);
});
