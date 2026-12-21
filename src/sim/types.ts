export type Character = 'alpha' | 'beta';

/** 순서 밖에서 켜는 스킬: 초월자 륀느의 기원, 쉐도우 플래시 (알파·베타), 에고 웨폰 */
export type BuffCode = 'rhinne' | 'sfAlpha' | 'sfBeta' | 'egoAlpha' | 'egoBeta';

/**
 * 에고 웨폰을 발동시킨 스킬. 순서의 위치로 가리킨다:
 * main은 seqIndex번째 본체 스킬, assist는 seqIndex번째 본체 스킬이 부른 어시스트
 */
export interface EgoTrigger {
  role: 'main' | 'assist';
  seqIndex: number;
}

/**
 * 에고 웨폰 발동 판정.
 * - fired: 발동 / cooldown: 같은 캐릭터 에고 웨폰의 재발동 대기시간(14초) 중이라 발동하지 않음
 * - missing: 그 동작이 없음 (어시스트가 나가지 못함 등)
 */
export interface EgoTriggerResult extends EgoTrigger {
  status: 'fired' | 'cooldown' | 'missing';
  actionId?: number;
  character?: Character;
  at?: number;
}

/** 쉐도우 플래시. 순서에 넣는 스킬(이 코드는 설치)이면서, 순서와 별개로 시작(0ms)에 폭파한 것으로 켤 수도 있다 (SimOptions.shadowFlash) */
export type ShadowFlash = 'sfAlpha' | 'sfBeta';

export type SkillCode =
  | 'a11'
  | 'a12'
  | 'a13'
  | 'a21'
  | 'a22'
  | 'a31'
  | 'a32'
  | 'a31w'
  | 'a41'
  | 'a42'
  | 'a43'
  | 'b11'
  | 'b12'
  | 'b21'
  | 'b22'
  | 'b31'
  | 'b32'
  | 'b41'
  | 'b42'
  | 'b43'
  | 'sr'
  | ShadowFlash
  | 'sfAlpha2'
  | 'sfBeta2';

/**
 * HEXA 마스터리 레벨. h1 문 스트라이크 계열, h2 플래시 어썰터 계열, h3 롤링 커브 계열, h4 윈드 커터 계열.
 * 시뮬레이션은 항상 최대 레벨(HEXA_MAX)로 계산한다. 공식 검증용으로만 레벨을 받는다.
 */
export interface HexaLevels {
  h1: number;
  h2: number;
  h3: number;
  h4: number;
}

export interface Delay {
  /** 다음 스킬이 연계 스킬이 아닐 때 */
  normal: number;
  /** 같은 체인의 다음 스킬로 이어질 때 */
  link?: number;
}

export interface SkillDef {
  code: SkillCode;
  name: string;
  /** 타임라인처럼 좁은 곳에 쓰는 이름 */
  short: string;
  /** 없으면 제로 공용 스킬: 그때의 본체가 쓰고, 태그를 일으키지 않는다 */
  character?: Character;
  /** 게임 내 스킬 ID (아이콘 추출용) */
  skillId: number;
  /** 같은 연계 체인의 다음 스킬 */
  chainNext?: SkillCode;
  /**
   * 같은 스킬을 다른 딜레이로 쓰는 경우의 원래 스킬 (벽 근처 롤링 커브 → 롤링 커브).
   * 재사용 대기시간·래피드 타임·아이콘은 원래 스킬과 같이 본다
   */
  variantOf?: SkillCode;
  /** 같은 아이콘을 쓰는 스킬을 구분하는 표시 (벽, 쉐도우 플래시의 폭) */
  variantLabel?: string;
  delay: Delay;
  /** 어시스트로 쓰일 때의 딜레이. 없으면 어시스트로 나가지 않는 스킬 */
  assistDelay?: Delay;
  /** 본체로 쓰면 상대 캐릭터가 어시스트로 쓰는 스킬. 없으면 어시스트를 부르지 않는다 */
  triggers?: SkillCode;
  /** 어시스트로 쓰일 때 피해량 배율 */
  assistDamageScale?: number;
  /** 피해량 (%) */
  damage: (hexa: HexaLevels) => number;
  /** 재사용 대기시간 (ms, 감소 적용 전). 없으면 쿨타임 없음 */
  cooldown?: number;
  /** false면 래피드 타임으로 이 스킬의 쿨타임이 줄지 않는다 */
  rapidTime?: false;
  /**
   * 후딜 동안 조작불능 (쉐도우 레인). 1태그의 마지막 스킬이면, 시전한 뒤 후딜 도중에 태그 가능 상태가 될 때만
   * 그 순간 태그해서 남은 후딜을 캔슬한다 (쉐레 캔슬). 시전할 때 이미 태그 가능 상태였으면 후딜을 다 채운다.
   */
  lockout?: true;
  /**
   * 1태그의 마지막 스킬일 때, 시전하고 태그할 수 있을 때까지의 최소 시간 (ms).
   * 없으면 이미 태그 가능 상태일 때 시전과 같은 시각에 태그한다
   */
  tagDelay?: number;
  /** 쉐도우 플래시 폭파. 동작 자체는 래피드 타임을 일으키지 않고, 폭파 시각부터 나가는 검격(SHADOW_FLASH)이 일으킨다 */
  detonates?: ShadowFlash;
  /** false면 에고 웨폰을 발동시키지 못한다 */
  egoWeapon?: false;
  /** 다른 스킬의 아이콘을 쓸 때 그 스킬 */
  iconOf?: SkillCode;
}

/** 고급 설정에서 바꾼 스킬 값. 없는 값은 스킬 데이터(skills.ts)의 값을 쓴다 */
export interface SkillOverride {
  delay?: Partial<Delay>;
  assistDelay?: Partial<Delay>;
  /** 피해량 (%) */
  damage?: number;
}

export type SkillOverrides = Partial<Record<SkillCode, SkillOverride>>;

export interface SimOptions {
  /**
   * 어시스트 가능 시간 (ms): 태그 후 이 시간 안에 본체가 쓴 스킬만 어시스트를 부르고,
   * 큐의 어시스트는 태그 + 이 시간까지(그 시각 포함) 나갈 차례가 돼야 나간다
   */
  assistDuration: number;
  /** 태그 후 첫 어시스트까지의 딜레이 */
  firstAssistDelay: number;
  /** 재사용 대기시간 고정 감소 (초, 모자 잠재능력 등) */
  cooldownReduction: number;
  /** 재사용 대기시간 % 감소 (메르세데스 유니온, 하이퍼 스킬 등) */
  cooldownPercent: number;
  /**
   * 초월자 륀느의 기원 버프. 켜면 순서 전체가 버프 지속시간 안이라고 보고,
   * 본체 스킬을 쓸 때마다 래피드 타임이 쓴 스킬까지 포함해 한 번 더 발동한다 (추가 타격의 래피드 타임).
   * 추가 타격의 피해량은 넣지 않는다.
   */
  rhinne: boolean;
  /** 쉐도우 플래시 폭파 (알파·베타 중 하나만). 없으면 꺼짐 */
  shadowFlash?: ShadowFlash;
  /** 에고 웨폰. 켜져 있을 때만 egoTriggers의 스킬이 그 스킬 캐릭터의 에고 웨폰을 발동시킨다 */
  egoWeapon?: boolean;
  /** 에고 웨폰을 발동시킨 스킬 (타임라인에서 고른다) */
  egoTriggers?: EgoTrigger[];
  /** 고급 설정: 스킬별 딜레이·피해량. 없으면 모두 스킬 데이터의 값 */
  skillOverrides?: SkillOverrides;
}

export interface SimInput {
  /** 본체가 쓰는 스킬 순서. 캐릭터가 바뀌는 곳에서 태그한다 */
  sequence: SkillCode[];
  options: SimOptions;
  /**
   * 첫 태그의 어시스트 캐릭터가 앞 태그 마지막 스킬의 남은 딜레이로 묶여 있는 시각 (ms, 시작 기준).
   * 앞 태그를 시뮬레이션하지 않고 그 영향만 넣을 때 쓴다 (콤보 탐색). 없으면 첫 어시스트 딜레이만 기다린다
   */
  carryOver?: number;
}

export type ActionRole = 'main' | 'assist' | 'wait';

export interface TimelineAction {
  id: number;
  character: Character;
  role: ActionRole;
  /** 태그 번호: 1태그, 2태그 … (1부터) */
  cycle: number;
  /** wait는 태그 직전 스킬을 가리킬 때만 있음 */
  skill?: SkillCode;
  label: string;
  start: number;
  /** 실제로 동작이 끝난 시각 (연계·캔슬·태그 반영) */
  end: number;
  /** 원래 딜레이대로라면 끝났을 시각 */
  naturalEnd: number;
  /** 어시스트 큐가 넘쳐서 캔슬됨 */
  canceled: boolean;
  /** 태그로 역할이 바뀌면서 동작이 끊김 */
  cutByTag: boolean;
  damage: number;
  /** main: 입력 순서에서의 위치 */
  seqIndex?: number;
  /** main: 쿨타임이 돌지 않아 기다린 시간 (ms). 이 동작의 start 직전 */
  cooldownWait?: number;
  /** 어시스트를 발동시킨 본체 동작 */
  triggeredBy?: number;
  /** wait: 이 대기를 만든 태그 직전 본체 동작 */
  refAction?: number;
}

/** 큐에 들어갔지만 나가지 못하고 사라진 어시스트 */
export interface DroppedAssist {
  cycle: number;
  character: Character;
  skill: SkillCode;
  triggeredBy: number;
  triggeredAt: number;
  /** 큐에서 꺼내졌을 시각 */
  wouldStart: number;
  /** expired: 어시스트 구간 끝 뒤에 나갈 차례라 사라짐, tag: 나가기 전에 태그 */
  reason: Exclude<QueueOutcome, 'started'>;
  /** 큐에서 사라진 시각 (구간 끝 또는 태그) */
  at: number;
}

/**
 * 어시스트 큐(1칸)에 들어가 있던 구간. 큐가 한 칸이라 한 시각에 하나뿐이다.
 * - started: 앞 동작이 끝나거나(연계 포함) 큐가 넘쳐서 꺼내져 나감. 어시스트 구간 끝 시각에 나가는 것까지 된다
 * - expired: 나갈 차례가 어시스트 구간 끝보다 늦어서 구간 끝에 사라짐
 * - tag: 나가기 전에 태그해서 사라짐
 */
export type QueueOutcome = 'started' | 'expired' | 'tag';

export interface QueuedAssist {
  cycle: number;
  character: Character;
  skill: SkillCode;
  /** 발동시킨 본체 동작 */
  triggeredBy: number;
  /** 큐에 들어간 시각 (발동 시각) */
  from: number;
  /** 큐에서 나간 시각 */
  to: number;
  outcome: QueueOutcome;
  /** started: 큐에서 나간 어시스트 동작 */
  actionId?: number;
}

export interface CycleResult {
  cycle: number;
  main: Character;
  assist: Character;
  /** 이 태그를 시작한 태그 시각 */
  start: number;
  /** 다음 태그 시각. 마지막 태그는 다음에 태그할 수 있는 시각 */
  tagOut: number;
  /**
   * 태그 가능 상태가 된 시각: 태그 시각 + 태그 쿨타임. 그때 진행 중인 어시스트가 있으면 그것이 끝난 시각
   * (사용자 확인)
   */
  tagAvailable: number;
  /** tagAvailable을 미룬 어시스트 동작 */
  tagBlockedBy?: number;
  /** 이 태그에서 어시스트가 발동할 수 있는 마지막 시각 */
  assistWindowEnd: number;
  /** 입력 순서에서 이 태그의 첫 스킬 위치 */
  firstIndex: number;
  skillCount: number;
  lastCast: number;
  mainEnd: number;
}

/**
 * 조작불능 후딜 스킬(쉐도우 레인)의 태그 캔슬 판정.
 * - canceled: 시전 뒤 후딜 도중에 태그 가능 상태가 되어 그 순간 태그, 남은 후딜 캔슬
 * - tooEarly: 시전할 때 이미 태그 가능 상태라 캔슬 못 하고 후딜을 다 채움
 * - tooLate: 후딜이 끝난 뒤에 태그
 * - notLast: 뒤에 같은 캐릭터 스킬이 이어져 태그하지 않음 (후딜을 다 채움)
 */
export type LockoutOutcome = 'canceled' | 'tooEarly' | 'tooLate' | 'notLast';

export interface LockoutCheck {
  /** 그 스킬의 본체 동작 */
  actionId: number;
  cycle: number;
  character: Character;
  skill: SkillCode;
  cast: number;
  /** 후딜이 끝나는 시각 */
  delayEnd: number;
  /** 그 1태그의 태그 가능 시각 (CycleResult.tagAvailable과 같음) */
  tagAvailable: number;
  /** tagAvailable을 미룬 어시스트 동작 */
  blockedBy?: number;
  /** 다음 태그 시각. notLast면 없음 */
  tagAt?: number;
  outcome: LockoutOutcome;
}

/** 래피드 타임 한 번으로 줄어든 스킬의 남은 재사용 대기시간 (ms) */
export interface CooldownChange {
  skill: SkillCode;
  before: number;
  after: number;
}

/** 순서와 별개로 일어나는 추가 공격 (기원 추가 타격, 쉐도우 플래시 폭파 검격). 모두 래피드 타임을 일으킨다 */
export interface ExtraAttack {
  source: BuffCode;
  /** 에고 웨폰: 알파·베타 */
  character?: Character;
  at: number;
  /** 몇 번째 공격 (쉐도우 플래시 검격, 에고 웨폰, 1부터) */
  hit?: number;
  /** 기원 추가 타격·에고 웨폰·순서에 넣은 쉐도우 플래시 폭파를 일으킨 동작 */
  triggeredBy?: number;
  /**
   * 피해량 (%). 순서의 피해량 합계에는 넣지 않는다. 기원 추가 타격은 0.
   * 순서에 넣은 쉐도우 플래시의 검격은 폭파 동작의 피해량에 이미 들어 있다
   */
  damage: number;
  cooldowns: CooldownChange[];
}

export interface SimResult {
  actions: TimelineAction[];
  dropped: DroppedAssist[];
  /** 어시스트 큐에 들어가 있던 구간, 들어간 시각 순 */
  queue: QueuedAssist[];
  cycles: CycleResult[];
  /** 추가 공격, 시각 순 */
  extraAttacks: ExtraAttack[];
  /** 에고 웨폰을 켰을 때, 고른 스킬마다 발동 판정 */
  egoTriggers: EgoTriggerResult[];
  /** 조작불능 후딜 스킬마다 태그 캔슬 판정 */
  lockouts: LockoutCheck[];
  /** 마지막 태그 뒤에 태그할 수 있는 시각 = 이 순서의 길이 */
  duration: number;
  totalDamage: number;
  /** 초당 피해량 (%/s) */
  dps: number;
  /** 타임라인에 그릴 끝 시각 */
  timelineEnd: number;
}
