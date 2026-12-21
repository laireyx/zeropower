/*
 * 제로 태그 시뮬레이션
 *
 * 입력은 본체가 쓰는 스킬 순서 하나다. 연속된 같은 캐릭터 스킬이 1태그가 되고,
 * 캐릭터가 바뀌는 곳에서 태그한다. 시각 0에 첫 스킬의 캐릭터로 태그해 들어왔다고 본다.
 * 공용 스킬(쉐도우 레인)은 그때의 본체가 쓰고 태그를 일으키지 않는다.
 *
 * 규칙 (출처는 docs/references.md):
 * - 본체 딜레이: 다음 스킬이 같은 체인의 다음 스킬이면 연계 딜레이, 아니면 일반 딜레이.
 * - 태그 가능 상태: 직전 태그로부터 태그 쿨타임(3,120ms)이 지나면 된다. 그때 진행 중인 어시스트가 있으면
 *   그 어시스트가 끝날 때까지 밀린다 (사용자 확인: 문피쉐 ×3은 마지막 어퍼 슬래시 어시스트가 끝나는 3,420ms쯤 태그).
 *   태그 직전 스킬의 남은 딜레이(어시스트 줄의 대기)로는 밀리지 않는다.
 * - 태그: 태그 시각은 상대 캐릭터 스킬을 쓰는 순간이다. 그때 쓰던 스킬의 남은 딜레이는 캔슬된다.
 *   시뮬레이터는 상대 캐릭터 스킬을 쓸 수 있는 가장 이른 시각에 쓴다고 본다: 1태그 마지막 스킬 시전 시각,
 *   태그 가능 시각, 그 스킬의 쿨타임이 도는 시각 중 가장 늦은 때 (쉐레 캔슬은 아래).
 *   마지막 스킬이 롤링 어썰터면 시전 시각 + 90ms부터 태그할 수 있다 (tagDelay). 다른 스킬은 시전과 같은 시각에 태그할 수 있다고 본다.
 *   마지막 태그 뒤에는 다음 스킬이 없으므로, 마지막 스킬 시전 시각과 태그 가능 시각 중 늦은 쪽을 순서 전체의 길이로 쓴다.
 * - 쉐레 캔슬 (lockout 스킬, 쉐도우 레인): 후딜 동안 조작불능이다. 1태그의 마지막 스킬이면,
 *   시전한 뒤 후딜 도중에 태그 가능 상태가 될 때만 그 순간 태그해서 남은 후딜을 캔슬한다.
 *   시전할 때 이미 태그 가능 상태였으면 후딜이 끝난 뒤 태그한다. 쉐도우 레인은 어시스트를 부르지 않는다.
 * - 재사용 대기시간: 쿨타임이 돌지 않은 스킬은 돌 때까지 기다렸다가 쓴다 (태그도 같이 밀린다).
 *   래피드 타임: 본체가 스킬을 쓸 때마다, 그 스킬과 같은 체인(같은 키)을 뺀 모든 스킬의 남은 쿨타임이
 *   RAPID_TIME만큼 줄어든다 (rapidTime: false인 스킬은 빼고).
 *   어시스트는 쿨타임과 무관하고 래피드 타임도 일으키지 않는 것으로 본다.
 * - 초월자 륀느의 기원 (rhinne): 본체 스킬을 쓸 때마다 래피드 타임이 한 번 더 발동해서,
 *   방금 쓴 스킬을 포함한 모든 스킬의 남은 쿨타임을 RAPID_TIME만큼 더 줄인다. 추가 타격 피해량은 넣지 않는다.
 * - 어시스트: 태그 후 assistDuration(어시스트 가능 시간, 설정, 기본 3,060ms) 동안 본체가 쓴 스킬마다
 *   상대가 대응 스킬을 쓴다. 다음 태그로 본체가 되면 진행 중이던 동작은 끊긴다.
 * - 첫 어시스트: 태그 + firstAssistDelay와, 나가는 캐릭터의 태그 직전 스킬이 끝나는 시각 중 늦은 쪽부터.
 *   그 전까지 어시스트 캐릭터는 대기 동작 중인 것으로 본다.
 * - 큐 (1칸):
 *   어시스트 캐릭터가 동작 중이면 새 어시스트는 큐에 들어간다.
 *   큐가 차 있는데 또 들어오면 현재 동작을 캔슬하고, 큐에 있던 스킬을 바로 쓰고, 새 것을 큐에 넣는다.
 *   큐의 스킬은 앞 동작이 끝나거나 연계로 나간다. 나갈 차례가 어시스트 구간 끝(태그 + assistDuration) 이하면 나가고,
 *   그보다 늦으면 구간 끝에 사라진다. 아래 사용자 확인은 구간 끝을 3,000ms로 두고 맞춘 것이다
 *   (윈문윈문의 파워 스텀프는 3,000ms에 나가고, 기원 중 윈윈문윈 → 쉐레의 마지막 어스 브레이크는 3,150ms 차례라
 *   나가지 않는다. 구간 끝 뒤 차례는 본체가 스킬 도중이어도 나가지 않는다: 플래시 스핀 / 문피쉐 / 윈윈스 / 문피쉐
 *   (+ 롤커)의 3,180ms 차례 어퍼 슬래시).
 *   나가기 전에 태그하면 사라진다. 예외: 기원 중 윈윈스 ×4의 마지막 어스 브레이크는 3,000ms 차례인데도 실측에서
 *   나가지 않지만 특수한 예외로 보고 넣지 않는다 (사용자 결정).
 * - 어시스트 딜레이: 다음 어시스트가 같은 체인의 다음 스킬이면 연계 딜레이 뒤에 이어서 나간다.
 * - 쉐도우 플래시 (shadowFlash, 알파·베타 중 하나): 딜 사이클과 별개로, 순서 시작(0ms)에 폭파했다고 본다.
 *   순서에 넣을 수도 있다: 한 번 쓰면 설치, 다시 쓰면 폭파이고 검격은 폭파 시각부터 센다. 이때는 피해량을 합계에 넣는다.
 *   설치는 다른 스킬처럼 래피드 타임을 일으키고, 폭파 동작 자체는 일으키지 않는다 (사용자 확인).
 *   폭파 검격(SHADOW_FLASH의 시각)마다 래피드 타임이 한 번 발동해 모든 스킬의 남은 쿨타임을 RAPID_TIME만큼 줄인다.
 *   검격은 태그와 상관없이 일어나고, 기원 추가 타격은 일으키지 않는다. 버튼으로 켠 폭파의 피해량은 합계에 넣지 않는다.
 * - 에고 웨폰 (egoWeapon, egoTriggers): 타임라인에서 고른 스킬(본체·어시스트)이 그 시전 시각에 그 캐릭터의 에고 웨폰을 발동시킨다.
 *   공격(EGO_WEAPON의 시각)마다 래피드 타임 1회. 같은 캐릭터 에고 웨폰은 재발동 대기시간(14초) 안에 다시 발동하지 않는다.
 *   공격이 쿨타임을 줄여 뒤 스킬·어시스트 시각이 바뀔 수 있으므로, 공격 시각이 더 바뀌지 않을 때까지 다시 시뮬레이션한다.
 * - 추가 공격 (extraAttacks): 기원 추가 타격, 쉐도우 플래시 검격, 에고 웨폰 공격을 줄어든 쿨타임과 함께 기록한다.
 */
import {
  baseSkill,
  CHAIN_ROOT,
  EGO_CODE,
  EGO_COOLDOWN,
  EGO_WEAPON,
  HEXA_MAX,
  RAPID_TIME,
  SHADOW_FLASH,
  SKILLS,
} from './skills.ts';
import type {
  BuffCode,
  Character,
  EgoTrigger,
  EgoTriggerResult,
  CooldownChange,
  ExtraAttack,
  DroppedAssist,
  LockoutCheck,
  LockoutOutcome,
  CycleResult,
  QueuedAssist,
  SimInput,
  SimOptions,
  SimResult,
  ShadowFlash,
  SkillCode,
  Delay,
  TimelineAction,
} from './types.ts';

/**
 * 태그 쿨타임 (ms): 직전 태그로부터 이 시간이 지나야 태그 가능 상태가 된다.
 * 3000이 아니라 3120 (사용자 확인, 2026-12-06). 고정값이라 설정에 두지 않는다.
 */
export const TAG_COOLDOWN = 3120;

export const DEFAULT_OPTIONS: SimOptions = {
  // 어시스트 가능 시간 기본값 3,060ms (사용자 결정, 2026-12-07). 설정에서 바꿀 수 있다
  assistDuration: 3060,
  firstAssistDelay: 60,
  cooldownReduction: 3,
  cooldownPercent: 6,
  rhinne: false,
};

type Overridable = Pick<SimOptions, 'skillOverrides'>;

/** 피해량은 HEXA 최대 레벨 기준. 고급 설정 값이 있으면 그 값 (다른 딜레이 버전은 원래 스킬의 값) */
export const skillDamage = (code: SkillCode, o?: Overridable) =>
  o?.skillOverrides?.[baseSkill(code)]?.damage ?? SKILLS[code].damage(HEXA_MAX);

/**
 * 고급 설정을 반영한 본체 딜레이. 다른 딜레이 버전(롤링 커브 (벽))은 연계 딜레이만 따로 두고,
 * 일반 딜레이는 원래 스킬의 값을 쓴다
 */
export function skillDelay(code: SkillCode, o?: Overridable): Delay {
  const { delay, variantOf } = SKILLS[code];
  const own = o?.skillOverrides?.[code]?.delay;
  const normal = variantOf ? skillDelay(variantOf, o).normal : (own?.normal ?? delay.normal);
  const link = own?.link ?? delay.link;
  return link === undefined ? { normal } : { normal, link };
}

/** 고급 설정을 반영한 어시스트 딜레이. 없으면 어시스트로 나가지 않는 스킬 */
export function assistDelayOf(code: SkillCode, o?: Overridable): Delay | undefined {
  const delay = SKILLS[code].assistDelay;
  if (!delay) return undefined;
  const own = o?.skillOverrides?.[code]?.assistDelay;
  const normal = own?.normal ?? delay.normal;
  const link = own?.link ?? delay.link;
  return link === undefined ? { normal } : { normal, link };
}

/**
 * 재사용 대기시간 감소 (인벤 2304/48082):
 * % 감소를 먼저 곱하고, 고정 감소(초)는 10초까지는 1초씩, 10초 아래로는 1초당 5%씩 줄인다.
 * 고정 감소로는 5초 미만이 되지 않는다.
 */
export function reducedCooldown(base: number, o: Pick<SimOptions, 'cooldownReduction' | 'cooldownPercent'>): number {
  let t = base * (1 - o.cooldownPercent / 100);
  if (o.cooldownReduction > 0 && t > 5000) {
    const seconds = o.cooldownReduction * 1000;
    const direct = Math.min(seconds, Math.max(0, t - 10000));
    t -= direct;
    const rest = seconds - direct;
    if (rest > 0) t *= 1 - 0.05 * (rest / 1000);
    t = Math.max(5000, t);
  }
  return Math.round(Math.max(0, t));
}

/**
 * 본체가 code를 at에 썼을 때 쿨타임 갱신. readyAt은 스킬 → 쿨타임이 끝나는 시각 (다른 딜레이 버전은 원래 스킬로 센다,
 * readyTime으로 읽는다).
 * 래피드 타임으로 다른 체인 스킬의 남은 쿨타임을 줄이고, 쓴 스킬의 쿨타임을 시작한다.
 * 초월자 륀느의 기원 중이면 래피드 타임이 쓴 스킬까지 포함해 모든 스킬을 한 번 더 줄인다.
 * 기원 추가 타격이 줄인 쿨타임을 돌려준다 (기원이 꺼져 있으면 undefined).
 */
export function applySkillUse(
  readyAt: Map<SkillCode, number>,
  code: SkillCode,
  at: number,
  o: SimOptions,
): CooldownChange[] | undefined {
  rapidTime(readyAt, at, (other) => CHAIN_ROOT[other] !== CHAIN_ROOT[code]);
  const cd = cooldownOf(code, o);
  if (cd > 0) readyAt.set(baseSkill(code), at + cd);
  return o.rhinne ? rapidTime(readyAt, at, () => true) : undefined;
}

/** code의 쿨타임이 끝나는 시각 (쿨타임이 돌고 있지 않으면 0) */
export function readyTime(readyAt: Map<SkillCode, number>, code: SkillCode): number {
  return readyAt.get(baseSkill(code)) ?? 0;
}

/** 래피드 타임 한 번: applies인 스킬의 남은 쿨타임을 RAPID_TIME만큼 줄인다. 줄어든 스킬을 돌려준다 */
function rapidTime(
  readyAt: Map<SkillCode, number>,
  at: number,
  applies: (code: SkillCode) => boolean,
): CooldownChange[] {
  const changes: CooldownChange[] = [];
  for (const [code, until] of readyAt) {
    if (until > at && SKILLS[code].rapidTime !== false && applies(code)) {
      const next = Math.max(at, until - RAPID_TIME);
      readyAt.set(code, next);
      changes.push({ skill: code, before: until - at, after: next - at });
    }
  }
  return changes;
}

/** 감소를 적용한 스킬의 재사용 대기시간 (ms). 쿨타임이 없으면 0 */
export function cooldownOf(code: SkillCode, o: SimOptions): number {
  const base = SKILLS[code].cooldown;
  return base === undefined ? 0 : reducedCooldown(base, o);
}

export function otherCharacter(c: Character): Character {
  return c === 'alpha' ? 'beta' : 'alpha';
}

/**
 * 순서의 스킬마다 그 스킬을 쓰는 캐릭터. 공용 스킬은 바로 앞 스킬의 캐릭터가 쓰고,
 * 순서 맨 앞이면 뒤에 처음 나오는 캐릭터 스킬의 캐릭터 (없으면 알파)
 */
export function resolveCharacters(sequence: SkillCode[]): Character[] {
  const out: Character[] = [];
  for (const [i, code] of sequence.entries()) {
    const own = SKILLS[code].character;
    if (own) out.push(own);
    else if (i > 0) out.push(out[i - 1]);
    else out.push(sequence.map((c) => SKILLS[c].character).find((c) => c !== undefined) ?? 'alpha');
  }
  return out;
}

/** 본체로 쓸 때의 딜레이 */
export function mainDelay(code: SkillCode, next: SkillCode | undefined, o?: Overridable): number {
  const delay = skillDelay(code, o);
  const { chainNext } = SKILLS[code];
  if (next === undefined || next !== chainNext || delay.link === undefined) return delay.normal;
  return delay.link;
}

/** 어시스트 캐릭터가 동작 cur 중일 때, 다음 어시스트 next를 시작할 수 있는 시각 */
function freeAt(cur: TimelineAction, next: SkillCode, o: Overridable): number {
  if (cur.role !== 'assist') return cur.end;
  const delay = assistDelayOf(cur.skill!, o)!;
  const linked = next === SKILLS[cur.skill!].chainNext && delay.link !== undefined;
  return cur.start + (linked ? delay.link! : delay.normal);
}

interface Cycle {
  cycle: number;
  main: Character;
  firstIndex: number;
  /** 본체 동작 */
  actions: TimelineAction[];
  /** 어시스트 캐릭터의 동작 (대기, 어시스트). 태그 시각이 정해지면 잘라서 결과에 넣는다 */
  lane: TimelineAction[];
  /** 큐에 들어갔지만 나가지 못하고 사라진 어시스트 */
  dropped: DroppedAssist[];
  /** 어시스트 구간이 끝날 때 큐에 남아 있던 어시스트 (구간 끝 뒤에 나갈 차례) */
  leftover?: Pending & { wouldStart: number };
  start: number;
  lastCast: number;
  mainEnd: number;
  /** 태그 가능 시각: 태그 쿨타임이 끝날 때 진행 중인 어시스트가 있으면 그것이 끝날 때 */
  tagAvailable: number;
  /** tagAvailable을 미룬 어시스트 */
  tagBlockedBy?: number;
  /** 다음 태그 첫 스킬을 쓸 수 있는 가장 이른 시각 */
  tagReady: number;
  tagOut: number;
}

interface Pending {
  skill: SkillCode;
  at: number;
  by: number;
}

/** 순서와 별개로 정해진 시각에 일어나 래피드 타임을 일으키는 공격 (쉐도우 플래시 검격, 에고 웨폰) */
interface ScheduledHit {
  at: number;
  source: BuffCode;
  character?: Character;
  hit: number;
  damage: number;
  /** 에고 웨폰을 발동시킨 스킬 */
  trigger?: EgoTrigger;
  /** 순서에 넣은 쉐도우 플래시의 폭파 동작 */
  triggeredBy?: number;
}

/** 에고 웨폰 공격 시각이 더 바뀌지 않을 때까지 다시 도는 최대 횟수 */
const EGO_PASSES = 8;

export function simulate(input: SimInput): SimResult {
  const o = input.options;
  const triggers = o.egoWeapon ? (o.egoTriggers ?? []) : [];
  let ego: ScheduledHit[] = [];
  let pass = run(input, ego);
  if (triggers.length === 0) return pass.result;
  let judged = judgeEgo(pass.result, triggers);
  for (let i = 0; i < EGO_PASSES; i++) {
    const next = egoHits(judged);
    const same =
      next.length === ego.length && next.every((h, j) => h.at === ego[j].at && h.character === ego[j].character);
    if (same) break;
    ego = next;
    pass = run(input, ego);
    judged = judgeEgo(pass.result, triggers);
  }
  // 에고 웨폰 공격에 발동시킨 동작을 붙인다
  const key = (t: EgoTrigger) => `${t.role}${t.seqIndex}`;
  const actionOf = new Map(judged.map((j) => [key(j), j.actionId]));
  for (const [e, t] of pass.triggerOf) {
    const id = actionOf.get(key(t));
    if (id !== undefined) e.triggeredBy = id;
  }
  return { ...pass.result, egoTriggers: judged };
}

/**
 * 고른 스킬마다 동작을 찾고, 시각 순으로 캐릭터별 재발동 대기시간을 따져 발동 여부를 정한다.
 * 어떤 에고 웨폰이 나가는지는 그 스킬의 캐릭터로 정한다 (알파 스킬은 알파 에고 웨폰)
 */
function judgeEgo(r: SimResult, triggers: EgoTrigger[]): EgoTriggerResult[] {
  const mains = r.actions.filter((a) => a.role === 'main');
  const seqOf = new Map(mains.map((a) => [a.id, a.seqIndex!]));
  const mainBySeq = new Map(mains.map((a) => [a.seqIndex!, a]));
  const assistBySeq = new Map(
    r.actions
      .filter((a) => a.role === 'assist' && a.triggeredBy !== undefined)
      .map((a) => [seqOf.get(a.triggeredBy!)!, a]),
  );
  const found = triggers.map((t) => ({ t, a: (t.role === 'main' ? mainBySeq : assistBySeq).get(t.seqIndex) }));
  const lastFired = new Map<Character, number>();
  const status = new Map<EgoTrigger, EgoTriggerResult['status']>();
  for (const { t, a } of [...found].sort((x, y) => (x.a?.start ?? Infinity) - (y.a?.start ?? Infinity))) {
    if (!a) {
      status.set(t, 'missing');
      continue;
    }
    const last = lastFired.get(a.character);
    if (last !== undefined && a.start < last + EGO_COOLDOWN) {
      status.set(t, 'cooldown');
      continue;
    }
    lastFired.set(a.character, a.start);
    status.set(t, 'fired');
  }
  return found.map(({ t, a }) => ({
    ...t,
    status: status.get(t)!,
    ...(a ? { actionId: a.id, character: a.character, at: a.start } : {}),
  }));
}

function egoHits(judged: EgoTriggerResult[]): ScheduledHit[] {
  return judged
    .filter((j) => j.status === 'fired')
    .flatMap((j) =>
      EGO_WEAPON[j.character!].hits.map((d, i) => ({
        at: j.at! + d,
        source: EGO_CODE[j.character!],
        character: j.character,
        hit: i + 1,
        damage: EGO_WEAPON[j.character!].damage,
        trigger: { role: j.role, seqIndex: j.seqIndex },
      })),
    )
    .sort((a, b) => a.at - b.at);
}

/** 쉐도우 플래시를 at에 폭파했을 때의 검격 */
function flashHits(code: ShadowFlash, at: number, damage: number, triggeredBy?: number): ScheduledHit[] {
  const { hits } = SHADOW_FLASH[code];
  return hits.map((d, i) => ({ at: at + d, source: code, hit: i + 1, damage, triggeredBy }));
}

/** 시뮬레이션 한 번. scheduled: 에고 웨폰 공격 (쉐도우 플래시 검격은 설정에서 더한다) */
function run(
  { sequence, options: o, carryOver }: SimInput,
  scheduled: ScheduledHit[],
): { result: SimResult; triggerOf: Map<ExtraAttack, EgoTrigger> } {
  const actions: TimelineAction[] = [];
  const dropped: DroppedAssist[] = [];
  const lockouts: LockoutCheck[] = [];

  let nextId = 0;
  const make = (a: Omit<TimelineAction, 'id' | 'canceled' | 'cutByTag'>): TimelineAction => ({
    ...a,
    id: nextId++,
    canceled: false,
    cutByTag: false,
  });

  // 쿨타임이 끝나는 시각
  const readyAt = new Map<SkillCode, number>();

  // 순서와 별개인 추가 공격. 정해진 시각의 공격은 시각 순으로, 본체 스킬을 정하기 전에 그 시각까지 일으킨다
  const extraAttacks: ExtraAttack[] = [];
  const triggerOf = new Map<ExtraAttack, EgoTrigger>();
  const flash = o.shadowFlash;
  const hits: ScheduledHit[] = [...(flash ? flashHits(flash, 0, SHADOW_FLASH[flash].damage) : []), ...scheduled].sort(
    (a, b) => a.at - b.at,
  );
  let nextHit = 0;
  const fireHitsUpTo = (t: number) => {
    for (; nextHit < hits.length && hits[nextHit].at <= t; nextHit++) {
      const h = hits[nextHit];
      const e: ExtraAttack = {
        source: h.source,
        ...(h.character ? { character: h.character } : {}),
        at: h.at,
        hit: h.hit,
        damage: h.damage,
        ...(h.triggeredBy !== undefined ? { triggeredBy: h.triggeredBy } : {}),
        cooldowns: rapidTime(readyAt, h.at, () => true),
      };
      extraAttacks.push(e);
      if (h.trigger) triggerOf.set(e, h.trigger);
    }
  };
  /** earliest 이후 code를 쓸 수 있는 가장 이른 시각. 그 사이의 검격이 쿨타임을 줄이면 더 일찍 쓴다 */
  const castTime = (code: SkillCode, earliest: number) => {
    let t = earliest;
    for (;;) {
      fireHitsUpTo(t);
      const ready = readyTime(readyAt, code);
      if (ready <= t) return t;
      const hit = hits[nextHit]?.at;
      if (hit === undefined || hit >= ready) {
        fireHitsUpTo(ready);
        return ready;
      }
      t = hit;
    }
  };

  /**
   * 1태그 p의 어시스트를 태그 시각과 상관없이 돌린다.
   * busyUntil: 어시스트 캐릭터가 태그 직전 스킬의 남은 딜레이로 묶여 있는 시각
   */
  const runAssists = (p: Cycle, preTag: TimelineAction | undefined, busyUntil: number) => {
    const character = otherCharacter(p.main);
    const windowEnd = p.start + o.assistDuration;

    // 첫 어시스트 전까지의 대기. 태그 직전 스킬의 남은 딜레이가 있으면 그만큼 길어진다
    const firstReady = p.start + o.firstAssistDelay;
    let current: TimelineAction | null = null;
    if (busyUntil > firstReady) {
      current = make({
        character,
        role: 'wait',
        cycle: p.cycle,
        ...(preTag ? { skill: preTag.skill, label: preTag.label, refAction: preTag.id } : { label: '대기' }),
        start: p.start,
        end: busyUntil,
        naturalEnd: busyUntil,
        damage: 0,
      });
    } else if (o.firstAssistDelay > 0) {
      current = make({
        character,
        role: 'wait',
        cycle: p.cycle,
        label: '대기',
        start: p.start,
        end: firstReady,
        naturalEnd: firstReady,
        damage: 0,
      });
    }
    if (current) p.lane.push(current);

    let queue: Pending | null = null;

    const start = (q: Pending, at: number) => {
      // 연계로 다음 스킬이 이어지면 앞 동작은 그 시각에 끝난다
      if (current && current.end > at) current.end = at;
      const def = SKILLS[q.skill];
      const d = assistDelayOf(q.skill, o)!.normal;
      current = make({
        character,
        role: 'assist',
        cycle: p.cycle,
        skill: q.skill,
        label: def.short,
        start: at,
        end: at + d,
        naturalEnd: at + d,
        damage: skillDamage(q.skill, o) * (def.assistDamageScale ?? 1),
        triggeredBy: q.by,
      });
      p.lane.push(current);
    };

    const nextStart = (q: Pending) => Math.max(current ? freeAt(current, q.skill, o) : q.at, q.at);

    const flush = (upTo: number) => {
      if (!queue) return;
      const s = nextStart(queue);
      if (s > upTo) return;
      // 태그 전에 나가지 못하면 closeCycle에서 뺀다
      start(queue, s);
      queue = null;
    };

    for (const m of p.actions) {
      if (m.start >= windowEnd) break;
      const triggers = SKILLS[m.skill!].triggers;
      if (!triggers) continue;
      const q: Pending = { skill: triggers, at: m.start, by: m.id };
      flush(q.at);
      if (!queue && (!current || freeAt(current, q.skill, o) <= q.at)) {
        start(q, q.at);
      } else if (!queue) {
        queue = q;
      } else {
        current!.end = q.at;
        current!.canceled = true;
        start(queue, q.at);
        queue = q;
      }
    }
    // 큐의 스킬은 어시스트 구간 끝 시각까지만 나갈 수 있다 (끝 시각 포함, 사용자 확인)
    flush(windowEnd);
    if (queue) p.leftover = { ...queue, wouldStart: nextStart(queue) };
  };

  /** 태그 시각이 정해진 1태그를 마무리한다: 어시스트 줄을 태그에서 자르고, 쉐레 캔슬을 판정한다 */
  const closeCycle = (p: Cycle, tagOut: number, last: boolean) => {
    p.tagOut = tagOut;
    for (const a of p.lane) {
      // 태그 뒤에 나갈 어시스트는 나가지 못한다 (큐에 남아 있던 어시스트, 어시스트 지속시간이 태그 쿨타임보다 길 때)
      if (a.role === 'assist' && a.start >= tagOut) {
        const by = p.actions.find((m) => m.id === a.triggeredBy)!;
        p.dropped.push({
          cycle: p.cycle,
          character: a.character,
          skill: a.skill!,
          triggeredBy: by.id,
          triggeredAt: by.start,
          wouldStart: a.start,
          reason: 'tag',
          at: tagOut,
        });
        continue;
      }

      if (a.end > tagOut) {
        a.end = tagOut;
        a.cutByTag = true;
      }
      actions.push(a);
    }
    if (p.leftover) {
      // 구간 끝에 사라진다. 그 전에 태그했으면 태그로 사라진 것
      const windowEnd = p.start + o.assistDuration;
      const expired = windowEnd <= tagOut;
      p.dropped.push({
        cycle: p.cycle,
        character: otherCharacter(p.main),
        skill: p.leftover.skill,
        triggeredBy: p.leftover.by,
        triggeredAt: p.leftover.at,
        wouldStart: p.leftover.wouldStart,
        reason: expired ? 'expired' : 'tag',
        at: expired ? windowEnd : tagOut,
      });
    }
    dropped.push(...p.dropped);

    // 본체 줄에서는 태그 시각까지만 보이고, 남은 딜레이는 다음 태그 어시스트 쪽 대기로 이어진다
    const lastMain = p.actions.at(-1)!;
    if (!last && lastMain.end > tagOut) lastMain.end = tagOut;

    for (const [j, m] of p.actions.entries()) {
      if (!SKILLS[m.skill!].lockout) continue;
      const isLast = j === p.actions.length - 1;
      const outcome: LockoutOutcome = !isLast
        ? 'notLast'
        : p.tagAvailable <= m.start
          ? 'tooEarly'
          : tagOut < m.naturalEnd
            ? 'canceled'
            : 'tooLate';
      lockouts.push({
        actionId: m.id,
        cycle: p.cycle,
        character: p.main,
        skill: m.skill!,
        cast: m.start,
        delayEnd: m.naturalEnd,
        tagAvailable: p.tagAvailable,
        ...(p.tagBlockedBy !== undefined ? { blockedBy: p.tagBlockedBy } : {}),
        ...(isLast ? { tagAt: tagOut } : {}),
        outcome,
      });
    }
  };

  // 본체: 같은 캐릭터가 이어지는 구간마다 1태그
  const characters = resolveCharacters(sequence);
  const cycles: Cycle[] = [];
  for (let i = 0; i < sequence.length;) {
    const main = characters[i];
    const prev = cycles.at(-1);
    const firstIndex = i;
    const list: TimelineAction[] = [];
    let earliest = prev ? prev.tagReady : 0;
    for (; i < sequence.length && characters[i] === main; i++) {
      const code = sequence[i];
      const start = castTime(code, earliest);
      const d = mainDelay(code, sequence[i + 1], o);
      const action = make({
        character: main,
        role: 'main',
        cycle: cycles.length + 1,
        skill: code,
        label: SKILLS[code].short,
        start,
        end: start + d,
        naturalEnd: start + d,
        damage: skillDamage(code, o),
        seqIndex: i,
        ...(start > earliest ? { cooldownWait: start - earliest } : {}),
      });
      list.push(action);
      actions.push(action);
      const { detonates } = SKILLS[code];
      if (detonates) {
        // 검격은 모두 폭파보다 뒤라서, 이미 일으킨 공격의 순서는 바뀌지 않는다
        const perHit = action.damage / SHADOW_FLASH[detonates].hits.length;
        hits.push(...flashHits(detonates, start, perHit, action.id));
        hits.sort((a, b) => a.at - b.at);
      } else {
        const rhinne = applySkillUse(readyAt, code, start, o);
        if (rhinne)
          extraAttacks.push({ source: 'rhinne', at: start, triggeredBy: action.id, damage: 0, cooldowns: rhinne });
      }
      earliest = start + d;
    }
    const start = list[0].start;
    // 앞 태그는 이 태그 첫 스킬을 쓰는 순간 태그로 끝난다
    if (prev) closeCycle(prev, start, false);

    const p: Cycle = {
      cycle: cycles.length + 1,
      main,
      firstIndex,
      actions: list,
      lane: [],
      dropped: [],
      start,
      lastCast: list.at(-1)!.start,
      mainEnd: earliest,
      tagAvailable: 0,
      tagReady: 0,
      tagOut: 0,
    };
    cycles.push(p);
    const preTag = prev?.actions.at(-1);
    runAssists(p, preTag, preTag ? preTag.naturalEnd : start + (carryOver ?? 0));

    // 태그 가능 상태: 태그 쿨타임이 끝날 때 진행 중인 어시스트가 있으면 그것이 끝날 때 (사용자 확인).
    // 어시스트 줄의 동작은 시작 순서대로 있고 겹치지 않으므로 한 번 훑으면 된다
    p.tagAvailable = start + TAG_COOLDOWN;
    for (const a of p.lane) {
      if (a.role === 'assist' && a.start <= p.tagAvailable && a.end > p.tagAvailable) {
        p.tagAvailable = a.end;
        p.tagBlockedBy = a.id;
      }
    }
    const lastMain = list.at(-1)!;
    if (SKILLS[lastMain.skill!].lockout) {
      // 쉐레 캔슬: 시전 뒤에 태그 가능 상태가 되어야 그 순간 태그할 수 있다. 아니면 후딜을 다 채운다
      p.tagReady = p.tagAvailable > lastMain.start ? p.tagAvailable : lastMain.naturalEnd;
    } else {
      p.tagReady = Math.max(lastMain.start + (SKILLS[lastMain.skill!].tagDelay ?? 0), p.tagAvailable);
    }
  }
  const lastCycle = cycles.at(-1);
  if (lastCycle) closeCycle(lastCycle, lastCycle.tagReady, true);
  // 순서가 끝난 뒤의 검격도 기록한다
  fireHitsUpTo(Infinity);
  extraAttacks.sort((a, b) => a.at - b.at);

  actions.sort((a, b) => a.start - b.start || a.id - b.id);
  dropped.sort((a, b) => a.triggeredAt - b.triggeredAt);

  const cycleResults: CycleResult[] = cycles.map((p) => ({
    cycle: p.cycle,
    main: p.main,
    assist: otherCharacter(p.main),
    start: p.start,
    tagOut: p.tagOut,
    tagAvailable: p.tagAvailable,
    ...(p.tagBlockedBy !== undefined ? { tagBlockedBy: p.tagBlockedBy } : {}),
    assistWindowEnd: Math.min(p.start + o.assistDuration, p.tagOut),
    firstIndex: p.firstIndex,
    skillCount: p.actions.length,
    lastCast: p.lastCast,
    mainEnd: p.mainEnd,
  }));

  // 어시스트 큐: 발동 시각보다 늦게 나간 어시스트는 그동안 큐에 있었다.
  // 나가지 못한 어시스트는 구간 끝이나 태그 시각에 사라진다
  const mainStart = new Map(actions.filter((a) => a.role === 'main').map((a) => [a.id, a.start]));
  const queue: QueuedAssist[] = [];
  for (const a of actions) {
    if (a.role !== 'assist' || a.triggeredBy === undefined) continue;
    const from = mainStart.get(a.triggeredBy)!;
    if (a.start > from) {
      queue.push({
        cycle: a.cycle,
        character: a.character,
        skill: a.skill!,
        triggeredBy: a.triggeredBy,
        from,
        to: a.start,
        outcome: 'started',
        actionId: a.id,
      });
    }
  }
  for (const d of dropped) {
    queue.push({
      cycle: d.cycle,
      character: d.character,
      skill: d.skill,
      triggeredBy: d.triggeredBy,
      from: d.triggeredAt,
      to: d.at,
      outcome: d.reason,
    });
  }
  queue.sort((a, b) => a.from - b.from);

  const duration = cycles.at(-1)?.tagOut ?? 0;
  const totalDamage = actions.reduce((acc, a) => acc + a.damage, 0);

  const result: SimResult = {
    actions,
    dropped,
    queue,
    cycles: cycleResults,
    lockouts,
    extraAttacks,
    duration,
    totalDamage,
    dps: duration > 0 ? (totalDamage / duration) * 1000 : 0,
    timelineEnd: Math.max(duration, ...actions.map((a) => a.end), ...extraAttacks.map((e) => e.at)),
    egoTriggers: [],
  };
  return { result, triggerOf };
}
