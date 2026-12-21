import { SKILLS } from '../sim/skills.ts';
import type { ActionRole, Delay, LockoutCheck, SimResult, TimelineAction, SkillOverrides } from '../sim/types.ts';

const intFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 0 });
const damageFormat = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 });

export const fmtInt = (n: number) => intFormat.format(n);
export const fmtDamage = (n: number) => damageFormat.format(n);

export const ROLE_NAME: Record<ActionRole, string> = {
  main: '본체',
  assist: '어시스트',
  wait: '대기',
};

export function delayText(d: Delay): string {
  return d.link === undefined ? `${d.normal}` : `${d.normal} / 연계 ${d.link}`;
}

export function actionName(a: TimelineAction): string {
  if (a.role === 'wait') {
    return a.skill === undefined ? '첫 어시스트 대기' : `${SKILLS[a.skill].name} (남은 딜레이)`;
  }
  return SKILLS[a.skill!].name;
}

/** 동작 설명에 쓰는 조회표 */
export interface NoteContext {
  byId: Map<number, TimelineAction>;
  /** 조작불능 후딜 스킬의 본체 동작 → 쉐레 캔슬 판정 */
  lockoutBy: Map<number, LockoutCheck>;
  /** 태그 가능 상태를 미룬 어시스트 → 미뤄진 태그 가능 시각 */
  tagBlockerOf: Map<number, number>;
}

export function noteContext(result: SimResult): NoteContext {
  return {
    byId: new Map(result.actions.map((a) => [a.id, a])),
    lockoutBy: new Map(result.lockouts.map((l) => [l.actionId, l])),
    tagBlockerOf: new Map(
      result.cycles.filter((p) => p.tagBlockedBy !== undefined).map((p) => [p.tagBlockedBy!, p.tagAvailable]),
    ),
  };
}

/** 쉐레 캔슬이 됐는지 */
export const lockoutOk = (l: LockoutCheck) => l.outcome === 'canceled';
/** 캔슬하려 했지만 못 했는지 (뒤에 같은 캐릭터 스킬을 이어 쓴 것은 빼고) */
export const lockoutFailed = (l: LockoutCheck) => l.outcome === 'tooEarly' || l.outcome === 'tooLate';

/**
 * 쉐레 캔슬 판정 한 줄. 시전 시각은 따로 보여 준다.
 * 캔슬 여유: 시전부터 태그 가능 시각까지. 이 시간 안에서는 쉐레를 늦게 써도 캔슬된다
 */
export function lockoutText(l: LockoutCheck): string {
  switch (l.outcome) {
    case 'canceled':
      return `캔슬 여유 ${fmtInt(l.tagAvailable - l.cast)}ms`;
    case 'tooEarly':
      return l.tagAvailable === l.cast
        ? '캔슬 실패: 시전과 같은 시각에 태그 가능'
        : `캔슬 실패: 태그 가능(${fmtInt(l.tagAvailable)}ms)이 시전보다 ${fmtInt(l.cast - l.tagAvailable)}ms 빠름`;
    case 'tooLate':
      return `캔슬 없음: 태그 가능(${fmtInt(l.tagAvailable)}ms) 전에 후딜이 끝남`;
    case 'notLast':
      return '캔슬 없음: 뒤에 같은 캐릭터 스킬이 이어짐';
  }
}

/** 동작에 붙일 설명 */
export function actionNotes(a: TimelineAction, ctx: NoteContext): string[] {
  const notes: string[] = [];
  if (a.role === 'wait') {
    notes.push(a.skill === undefined ? '태그 후 첫 어시스트 딜레이' : '태그 직전 스킬의 남은 딜레이');
  }
  if (a.cooldownWait) notes.push(`쿨타임이 돌 때까지 ${fmtInt(a.cooldownWait)}ms 기다림`);
  if (a.triggeredBy !== undefined) {
    const by = ctx.byId.get(a.triggeredBy);
    if (by) notes.push(`← ${by.label} ${fmtInt(by.start)}ms`);
  }
  if (a.skill && SKILLS[a.skill].detonates) notes.push('피해량은 검격 3회의 합 (추가타 줄에 시각 표시)');
  const lockout = ctx.lockoutBy.get(a.id);
  if (lockout) notes.push(`쉐레: ${lockoutText(lockout)}`);
  if (a.role === 'main' && a.end < a.naturalEnd) {
    notes.push('태그 직전 스킬: 남은 딜레이는 어시스트 줄에서 이어짐');
  }
  if (a.canceled) {
    notes.push('어시스트 큐가 넘쳐 캔슬');
  } else if (a.role === 'assist' && a.end < a.naturalEnd && !a.cutByTag) {
    notes.push('연계로 다음 어시스트가 이어짐');
  }
  if (a.cutByTag) notes.push('태그로 본체가 되며 중단');
  const blocked = ctx.tagBlockerOf.get(a.id);
  if (blocked !== undefined) notes.push(`진행 중이라 태그 가능 상태를 ${fmtInt(blocked)}ms까지 미룸`);
  return notes;
}

/** 바꾼 값의 개수 */
export function overrideCount(overrides: SkillOverrides | undefined): number {
  let n = 0;
  for (const o of Object.values(overrides ?? {})) {
    if (o?.damage !== undefined) n++;
    n += Object.keys(o?.delay ?? {}).length + Object.keys(o?.assistDelay ?? {}).length;
  }
  return n;
}
