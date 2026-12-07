/**
 * 本地四类关系拆分与审核变更影响的端到端验证。
 * 运行：npm run examples
 *
 * 输入样例在 examples/ 下（全部为虚构人名、地名、年号与史料），
 * 生成的台账、核对单、回单和发布结果写入 var/examples/（.gitignore 忽略），
 * 并把结构化结论写到 var/examples/verification-report.json。
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import type {Work} from '../src/model.js';
import {prepare,reviewed,assignments} from '../src/review/desk.js';
import {publication} from '../src/edition/publish.js';
import {decisions} from './fixture.js';

const root=join(dirname(fileURLToPath(import.meta.url)),'..','..');
const examplesDir=join(root,'examples');
const outDir=join(root,'var','examples');
const cli=join(root,'dist','src','cli.js');
rmSync(outDir,{recursive:true,force:true});
mkdirSync(outDir,{recursive:true});

const readJson=(path:string):any=>JSON.parse(readFileSync(path,'utf8'));
const writeJson=(name:string,body:unknown)=>writeFileSync(join(outDir,name),JSON.stringify(body,null,2)+'\n','utf8');
function runCli(command:string,args:string[],out?:string):any{
  const full=[cli,command,...args];
  if(out) full.push('--out',join(outDir,out));
  const stdout=execFileSync(process.execPath,full,{encoding:'utf8'});
  return stdout.trim()?JSON.parse(stdout):null;
}
const check=(condition:unknown,message:string)=>assert.ok(condition,message);
const loadWork=(relative:string):Work=>readJson(join(examplesDir,relative));

const report:any={
  generatedAt:new Date().toISOString(),
  note:'本地虚构示例：验证拆开的动作在初核/复核、局部否定修订携带与发布门禁中的影响',
  cases:[],propagation:null,blocking:null
};

function actionSummary(check:any){
  const a=check.assertion;
  return {
    id:a.id,
    kind:a.kind,
    subject:a.subject,
    object:a.object,
    view:a.view,
    state:check.state,
    actionRange:a.actionSpan?.quote??a.span.quote,
    predicate:a.predicate.quote,
    subjectBasis:a.subjectEvidence.span.quote,
    subjectAt:[a.subjectEvidence.span.start,a.subjectEvidence.span.end],
    objectBasis:a.objectEvidence.span.quote,
    negation:a.negation?.quote??null,
    coordination:a.coordination??null,
    provisional:a.provisional===true
  };
}

function inspectPatterns(){
  const workPath=join(examplesDir,'patterns.json');
  const receipt=runCli('import',[workPath],'patterns-desk.json');
  check(receipt.created===true,'patterns 台账导入应创建新文件');
  const desk=readJson(join(outDir,'patterns-desk.json'));
  const specs=[
    {id:'mixed-clip',title:'① 混合肯否',expect:3},
    {id:'resp-clip',title:'② 分别一一对应',expect:2},
    {id:'or-clip',title:'③ 两个地点可任选',expect:4},
    {id:'cross-clip',title:'④ 动作跨标点',expect:3}
  ];
  for (const spec of specs){
    const checks=desk.checks.filter((c:any)=>c.assertion.cue===spec.id).map(actionSummary);
    const alerts=desk.alerts.filter((a:any)=>a.cue===spec.id).map((a:any)=>({
      kind:a.kind,segment:a.span.quote,detail:a.detail,readings:a.readings??null
    }));
    check(checks.length===spec.expect,`${spec.title} 应拆出 ${spec.expect} 条动作，实际 ${checks.length}`);
    const item={id:spec.id,title:spec.title,sentence:desk.work.scenes.flatMap((s:any)=>s.cues).find((c:any)=>c.id===spec.id).text,
      actions:checks,alerts};
    report.cases.push(item);
    console.log(`\n${spec.title}  ${item.sentence}`);
    for (const row of checks){
      const tag=row.coordination?` [${row.coordination.mode}#${row.coordination.index}/${row.coordination.count}]`:(row.provisional?' [候选]':'');
      const neg=row.negation?` 否定=${row.negation}`:'';
      console.log(`  - ${row.kind.padEnd(11)} ${row.subject}→${row.object} ${row.view.padEnd(9)} 范围「${row.actionRange}」 主体依据「${row.subjectBasis}@${row.subjectAt[0]}」${neg}${tag} (${row.state})`);
    }
    for (const alert of alerts){
      console.log(`  ! 疑点 ${alert.kind} 段「${alert.segment}」：${alert.detail}`);
      if (alert.readings) console.log(`    候选读法：${alert.readings.map((r:any)=>`${r.subject}>${r.object}`).join('、')}`);
    }
  }
  // 关键不变量
  const mixed=report.cases[0].actions;
  check(mixed[2].view==='negated'&&mixed[2].negation==='未','混合句第三动作应为否定且否定词为“未”');
  check(mixed[0].negation===null&&mixed[1].negation===null,'否定不得波及前两个肯定动作');
  check(mixed[1].subjectAt[0]===0&&mixed[2].subjectAt[0]===0,'省略人名的动作必须回指第一处“阮岑”坐标');
  const resp=report.cases[1].actions;
  check(resp[0].subject==='ruan'&&resp[0].object==='ferry'&&resp[1].subject==='qiao'&&resp[1].object==='beiting',
    '分别句必须按顺序对应 阮岑→榆渡、阮峤→北庭');
  const orCase=report.cases[2];
  check(orCase.alerts[0]?.kind==='coordinate-ambiguity'&&orCase.alerts[0].segment==='榆渡或北庭','或字句必须留下“榆渡或北庭”疑点');
  check(orCase.actions.length===4&&orCase.actions.every((a:any)=>a.provisional),'或字句必须留下全部四种候选且标记为待选');
  const cross=report.cases[3].actions;
  check(cross.every((a:any)=>a.subject==='ruan'&&a.subjectAt[0]===0),'跨标点省略句三个动作都应沿用阮岑依据');
  console.log('\n[patterns] 四类字面拆分不变量全部通过。');
}

function signAll(deskFile:string,ticketPrefix:string,reviewer:string,note:string,outDesk:string){
  writeJson(`${ticketPrefix}-plan.json`,{kind:'researcher',ticket:`${ticketPrefix}-research`});
  const researchForm=runCli('dispatch',[deskFile,join(outDir,`${ticketPrefix}-plan.json`)],`${ticketPrefix}-form-r.json`);
  const formR=readJson(join(outDir,`${ticketPrefix}-form-r.json`));
  check(formR.rows.length===3,`${ticketPrefix} 初核单应列 3 条拆开的动作`);
  writeJson(`${ticketPrefix}-answer-r.json`,{
    ticket:formR.ticket,fingerprint:formR.fingerprint,reviewer,
    answers:formR.rows.map((row:any)=>({assertion:row.assertion,disposition:'approve',note}))
  });
  const recvR=runCli('receive',[deskFile,join(outDir,`${ticketPrefix}-form-r.json`),
    join(outDir,`${ticketPrefix}-answer-r.json`)],`${ticketPrefix}-research-desk.json`);
  check(recvR.reviewed.accepted===3,'初核回单应接受 3 条');

  writeJson(`${ticketPrefix}-plan-a.json`,{kind:'advisor',ticket:`${ticketPrefix}-advisor`});
  runCli('dispatch',[join(outDir,`${ticketPrefix}-research-desk.json`),join(outDir,`${ticketPrefix}-plan-a.json`)],
    `${ticketPrefix}-form-a.json`);
  const formA=readJson(join(outDir,`${ticketPrefix}-form-a.json`));
  check(formA.rows.length===3,`${ticketPrefix} 复核单应列 3 条已初核动作`);
  writeJson(`${ticketPrefix}-answer-a.json`,{
    ticket:formA.ticket,fingerprint:formA.fingerprint,reviewer:'historian',
    answers:formA.rows.map((row:any)=>({assertion:row.assertion,disposition:'approve',note:'复核：出处与动作范围逐字相符，可入科普说明'}))
  });
  const recvA=runCli('receive',[join(outDir,`${ticketPrefix}-research-desk.json`),
    join(outDir,`${ticketPrefix}-form-a.json`),join(outDir,`${ticketPrefix}-answer-a.json`)],outDesk);
  check(recvA.reviewed.accepted===3,'复核回单应接受 3 条');
  return readJson(join(outDir,outDesk));
}

function inspectPropagation(){
  const v1=join(examplesDir,'propagation','work-v1.json');
  const v2=join(examplesDir,'propagation','work-v2.json');

  runCli('import',[v1],'p1-desk.json');
  signAll(join(outDir,'p1-desk.json'),'prop-v1','clerk','初核：三个动作范围与甲叶引文逐字核对','p1-signed.json');
  writeJson('publish-v1-plan.json',{release:'example-prop-v1',mode:'companion'});
  runCli('publish',[join(outDir,'p1-signed.json'),join(outDir,'publish-v1-plan.json')],'edition-v1.json');
  const editionV1=readJson(join(outDir,'edition-v1.json'));
  const cueV1=editionV1.chapters[0].cues[0];
  check(cueV1.claims.length===3,'v1 完整签认后应发布 3 条关系');
  check(editionV1.rejected.length===0,'v1 不应有被暂扣字幕');

  runCli('import',[v2],'p2-desk.json');
  const carryStdout=runCli('carry',[join(outDir,'p1-signed.json'),join(outDir,'p2-desk.json')],'p2-carried.json');
  const carryReport=carryStdout.carry;
  check(carryReport!==undefined,'carry 命令应返回携带报告');
  const carriedDesk=readJson(join(outDir,'p2-carried.json'));

  writeJson('scene-filter.json',{scene:'main'});
  const sceneView=runCli('scene',[join(outDir,'p2-carried.json'),join(outDir,'scene-filter.json')]);
  const clipView=sceneView.result[0];
  const consoleRows=clipView.claims.map((claim:any)=>({
    action:claim.actionSpan.quote,stage:claim.decision,
    reviews:claim.review.map((r:any)=>`${r.role}:${r.reviewer}/${r.disposition}`)
  }));

  writeJson('publish-v2-plan.json',{release:'example-prop-v2',mode:'companion'});
  runCli('publish',[join(outDir,'p2-carried.json'),join(outDir,'publish-v2-plan.json')],'edition-v2.json');
  const editionV2=readJson(join(outDir,'edition-v2.json'));
  const cueV2=editionV2.chapters[0].cues[0];

  writeJson('explain-filter.json',{scene:'main',cue:'clip'});
  const explain=runCli('explain',[join(outDir,'p2-carried.json'),join(outDir,'explain-filter.json')]);
  const explainActions=(explain.clauses??[]).flatMap((clause:any)=>clause.actions??[]);
  console.log('  explain 命令回看动作分段：');
  for (const action of explainActions){
    console.log(`    段${action.index}「${action.range.quote}」 谓词=${action.predicates.map((p:any)=>p.span.quote).join('/')||'无'} 绑定断言=${action.accepted.length} 疑点=${action.alerts.length}`);
  }

  const propagation={
    v1:{sentence:loadWork('propagation/work-v1.json').scenes[0].cues[0].text,publishedClaims:cueV1.claims.length},
    v2:{sentence:loadWork('propagation/work-v2.json').scenes[0].cues[0].text},
    carry:carryReport,
    consoleRows,
    v2PublishedClaims:cueV2.claims.map((claim:any)=>({id:claim.id,range:claim.range.quote??claim.range})),
    v2Rejected:editionV2.rejected
  };
  report.propagation=propagation;

  console.log('\n⑤ 局部否定修改 → 签认携带（carry）');
  console.log(`  v1 原句：${propagation.v1.sentence}`);
  console.log(`  v2 改后：${propagation.v2.sentence}`);
  console.log(`  携带保留 ${carryReport.carried.length} 条动作的签认，共 ${carryReport.reviewsCarried} 条审阅记录：`);
  for (const entry of carryReport.carried){
    console.log(`    ✓ ${entry.key}  角色=${entry.roles.join('+')} 审阅人=${entry.reviewers.join('/')}  断言 ${entry.from.slice(0,10)}→${entry.to.slice(0,10)}`);
  }
  for (const item of carryReport.reopened){
    console.log(`    ↺ 回到待核 ${item.key} 原因=${item.reason}；旧签认 ${item.previousReviews.length} 条仅留报告：${item.previousReviews.map((r:any)=>`${r.role}:${r.reviewer}`).join('、')}`);
  }
  for (const row of consoleRows){
    console.log(`  审核台回看「${row.action}」 阶段=${row.stage} 签认=[${row.reviews.join('；')||'无'}]`);
  }
  console.log(`  v2 发布说明携带正面关系 ${cueV2.claims.length} 条（v1 为 ${cueV1.claims.length} 条），被拒字幕 ${editionV2.rejected.length} 条`);

  check(carryReport.carried.length===2,'未变的两个动作应携带签认');
  check(carryReport.reopened.length===1&&carryReport.reopened[0].reason==='polarity-changed','被改否定的动作应回到待核');
  check(carriedDesk.reviews.length===4,'携带后台账应只有未变动作的 4 条签认');
  const appt=consoleRows.find((r:any)=>r.action==='阮岑担任校历使');
  const visit=consoleRows.find((r:any)=>r.action==='到访了榆渡');
  const neg=consoleRows.find((r:any)=>r.action==='但未使用青纹筹');
  check(appt.stage==='cleared'&&appt.reviews.length===2,'任职动作应保持 cleared 且两级签认可见');
  check(visit.stage==='cleared'&&visit.reviews.length===2,'到访动作应保持 cleared 且两级签认可见');
  check(neg.stage==='not-a-claim'&&neg.reviews.length===0,'被改的否定动作不应携带旧签认');
  check(cueV2.claims.length===2,'新版说明只能发布两条仍有效的正面关系');
  check(cueV2.text.includes('但未使用青纹筹'),'发布说明保留改后的原字幕全文');
}

function inspectBlockingMatrix(){
  const work=loadWork('propagation/work-v1.json');
  const desk=prepare(work);
  const rows=assignments(desk);
  check(rows.length===3,'阻断矩阵需要 3 条动作');
  const partial=reviewed(desk,rows.slice(0,2).flatMap(row=>decisions(row)));
  const cut=publication(partial,{release:'local-block',mode:'companion'});
  const blocked=cut.rejected.some(row=>row.scene==='main'&&row.cue==='clip');
  const pendingIssue=cut.issues.some((issue:any)=>issue.cue==='clip'&&issue.id===rows[2]!.check.assertion.id);
  const complete=reviewed(desk,rows.flatMap(row=>decisions(row)));
  const full=publication(complete,{release:'local-complete',mode:'companion'});
  const matrix={
    partial:{rejected:cut.rejected,hasPendingIssue:pendingIssue,publishedClaims:cut.chapters[0].cues.length?cut.chapters[0].cues[0]!.claims.length:0},
    complete:{rejected:full.rejected,publishedClaims:full.chapters[0].cues[0]!.claims.length}
  };
  report.blocking=matrix;
  console.log('\n⑥ 同一字幕的审核变更如何影响整条说明');
  console.log(`  仅前两个动作走完两级签认：发布被拒=${blocked}，待核问题=${pendingIssue}，该字幕进入 rejected`);
  console.log(`  第三个动作补齐签认后：rejected=${full.rejected.length}，发布 claims=${matrix.complete.publishedClaims}`);
  check(blocked&&pendingIssue,'同句未核对的正面断言必须阻止完整科普说明');
  check(full.rejected.length===0&&matrix.complete.publishedClaims===3,'全部核对后整条说明恢复发布');
}

function main(){
  inspectPatterns();
  inspectPropagation();
  inspectBlockingMatrix();
  report.ok=true;
  writeFileSync(join(outDir,'verification-report.json'),JSON.stringify(report,null,2)+'\n','utf8');
  console.log(`\n全部验证通过。结构化报告：${join(outDir,'verification-report.json')}`);
  console.log(`台账与流程产物目录：${outDir}`);
}
try{
  main();
}catch(error){
  report.ok=false;
  report.error=error instanceof Error?{name:error.name,message:error.message,stack:error.stack}:String(error);
  writeFileSync(join(outDir,'verification-report.json'),JSON.stringify(report,null,2)+'\n','utf8');
  console.error('\n验证失败：',error);
  process.exitCode=1;
}
