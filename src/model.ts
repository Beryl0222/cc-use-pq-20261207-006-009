export const entityKinds=['person','office','object','place'] as const;
export const claimKinds=['appointment','presence','use'] as const;
export const styles=['drama','explanation'] as const;
export const forms=['narrator','dialogue','note'] as const;
export const views=['asserted','fiction','question','hypothesis','negated'] as const;
export const sources=['primary','commentary'] as const;
export type EntityKind=typeof entityKinds[number];
export type ClaimKind=typeof claimKinds[number];
export type Style=typeof styles[number];
export type Form=typeof forms[number];
export type View=typeof views[number];

export interface Span {
  start:number;
  end:number;
  quote:string;
}
/** 拆开的并列对应结构：分别一一对应，或“或”选带来的多种读法。 */
export interface Coordination {
  mode:'respectively'|'disjunction';
  /** 本候选在该组中的序号（分别对应序号或候选读法序号）。 */
  index:number;
  count:number;
  /** 需要人工确认的关键段（分别结构的整体范围，或“或”选对象组）。 */
  segment:Span;
  /** “分别/各自”或连接“或/或者”的原词范围。 */
  marker:Span|null;
  subjects:Span[];
  objects:Span[];
}
export interface Alias {
  word:string;
  from:number|null;
  through:number|null;
}
export interface Entity {
  id:string;
  kind:EntityKind;
  name:string;
  aliases:Alias[];
}
export interface YearRule {
  name:string;
  first:number;
  last:number;
}
export interface Source {
  id:string;
  edition:string;
  credit:string;
  kind:typeof sources[number];
  text:string;
}
export interface Relation {
  kind:ClaimKind;
  subject:string;
  object:string;
}
export interface Attestation extends Relation {
  id:string;
  year:number;
  polarity:'supports'|'contradicts';
  document:string;
  span:Span;
}
export interface Cue {
  id:string;
  at:number;
  ends:number;
  form:Form;
  speaker:string|null;
  text:string;
}
export interface Scene {
  id:string;
  title:string;
  style:Style;
  anchorYear:number|null;
  cues:Cue[];
}
export interface Work {
  id:string;
  entities:Entity[];
  years:YearRule[];
  sources:Source[];
  attestations:Attestation[];
  scenes:Scene[];
}
export interface Piece {
  id:string;
  scene:string;
  cue:string;
  span:Span;
}
export interface Candidate extends Relation, Piece {
  view:View;
  year:number;
  yearEvidence:Piece|null;
  subjectEvidence:Piece;
  objectEvidence:Piece;
  predicate:Span;
  /** 该动作自身的小句原文范围（逗号/句号切分）；Piece.span 仍为原分句整段范围。 */
  actionSpan?:Span;
  /** 只管辖本动作的否定词原文范围（如“未”“并未”），肯定动作为 null。 */
  negation?:Span|null;
  /** 并列主体与并列对象的对应方式。 */
  coordination?:Coordination;
  /** 多种读法之一，尚未由人工选定，不能当作已认定的对应。 */
  provisional?:boolean;
  audience:Style;
  speaker:string|null;
}
export interface AlertReading {
  subject:string;
  object:string;
  subjectSpan:Span;
  objectSpan:Span;
}
export interface Alert {
  id:string;
  kind:'unclosed-delimiter'|'ambiguous-subject'|'ambiguous-object'|'unknown-year'|'mixed-predicate'|'unparsed-relation'|'coordinate-ambiguity';
  scene:string;
  cue:string;
  span:Span;
  detail:string;
  /** 存在多种读法时留下的可核查候选（主体/对象及各自原文坐标）。 */
  readings?:AlertReading[];
}
export interface Check {
  assertion:Candidate;
  support:Attestation[];
  contrary:Attestation[];
  background:Attestation[];
  state:'matched'|'unsupported'|'contested'|'fiction'|'nonassertion';
}
export interface Review {
  assertion:string;
  role:'researcher'|'advisor';
  reviewer:string;
  disposition:'approve'|'hold';
  fingerprint:string;
  note:string;
}
export interface Desk {
  schema:1;
  work:Work;
  checks:Check[];
  alerts:Alert[];
  fingerprint:string;
  reviews:Review[];
}
export interface CueRef {
  scene:Scene;
  cue:Cue;
}
