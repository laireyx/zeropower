/*
 * 스킬 데이터
 *
 * 딜레이: 디시 제로파워 갤 3718 딜레이 & 계수표 (2026.09.17, 풀공속, 6차 기준)
 * 피해량: jj9810/zero-skill-simulator의 계수 공식. HEXA 30레벨 기준으로 위 표의 값과 일치.
 * 어시스트 대응: jj9810/zero-skill-simulator
 * 재사용 대기시간: maplestory.io KMS 389 스킬 데이터 (6차 이전 기본 스킬 값)
 * 래피드 타임 감소량: 최신 값 5.2초 (KMS 389 데이터는 4초)
 * 쉐도우 레인: 계수는 KMS 389 데이터, 후딜 3,300ms는 사용자 확인 (2026-12-07), 쿨타임은 두지 않음 (사용자 결정, 2026-12-21)
 * 쉐도우 플래시: 딜레이는 KMS 클라이언트의 동작 길이 (2026-12-21), 쿨타임은 KMS 389 데이터
 * 자세한 출처는 docs/references.md 참고.
 */
import type { BuffCode, Character, HexaLevels, ShadowFlash, SkillCode, SkillDef } from './types.ts';

export type { BuffCode } from './types.ts';

/** HEXA 마스터리는 항상 최대 레벨로 계산한다 */
export const HEXA_MAX: HexaLevels = { h1: 30, h2: 30, h3: 30, h4: 30 };

/**
 * 래피드 타임: 스킬을 쓸 때마다, 쓴 스킬을 뺀 제로 공격 스킬(알파·베타 모두)의 재사용 대기시간 감소 (ms).
 * 같은 체인(같은 키)의 스킬은 같은 스킬로 친다: 윈드 커터 → 윈드 스트라이크 → 스톰 브레이크를 써도
 * 윈드 커터의 쿨타임은 줄지 않는다.
 * 초월자·5차·일부 6차 스킬은 제외되지만 이 시뮬레이터의 스킬은 모두 대상이다.
 * 최신 값은 5.2초 (maplestory.io KMS 389 데이터의 4초에서 바뀜).
 */
export const RAPID_TIME = 5200;

/** 문 스트라이크 계열 (마스터리 1) 최종 배율 */
const M1 = 2.8;
/** 나머지 계열 최종 배율 */
const M = 2.2;

const ROLLING_CURVE: SkillDef = {
  code: 'a31',
  name: '롤링 커브',
  short: '롤커',
  character: 'alpha',
  skillId: 101111200,
  cooldown: 10000,
  chainNext: 'a32',
  delay: { normal: 690, link: 690 },
  assistDelay: { normal: 690 },
  triggers: 'b31',
  // 검기 4타 = 검기 + 추가타 3회(최종 데미지 -70%)
  damage: ({ h3 }) => ((370 + 4 * h3) * 11 + (360 + 8 * h3) * 3 + (360 + 8 * h3) * 3 * 0.3 * 3) * M,
};

/**
 * 쉐도우 플래시: 한 번 쓰면 설치, 다시 쓰면 폭파 (설치 뒤 다른 스킬을 써도 다음은 폭파).
 * 딜레이는 모두 510: 알파·베타의 설치·폭파 동작 네 개가 모두 660ms이고 (KMS 클라이언트), 공속을 적용하면 510이다.
 * skipActionFrame이 없어서 설치 → 폭파(연계)도 따로 짧게 두지 않는다. 실측도 설치 → 폭파와 설치 → 다른 스킬이 같고,
 * 알파·베타 차이가 없다. 다만 평균은 483으로 조금 짧다 (docs/references.md)
 * 설치는 래피드 타임을 일으키고, 폭파는 검격 3회가 일으킨다. 어시스트는 부르지 않는다 (사용자 확인, 2026-12-21).
 * 피해량은 KMS 389 데이터 30레벨 × 쉐도우 플래시 강화 30레벨(최종 데미지 +60%). 폭파는 검격 3회의 합
 */
const SHADOW_FLASH_PLANT = {
  cooldown: 40000,
  // 5차 스킬이라 래피드 타임으로 줄지 않는다 (사용자 확인, 2026-12-08)
  rapidTime: false,
  egoWeapon: false,
} satisfies Partial<SkillDef>;

const shadowFlashDamage = (code: ShadowFlash) => SHADOW_FLASH[code].damage * SHADOW_FLASH[code].hits.length;

export const SKILLS: Record<SkillCode, SkillDef> = {
  a11: {
    code: 'a11',
    name: '문 스트라이크',
    short: '문',
    character: 'alpha',
    skillId: 101001200,
    chainNext: 'a12',
    delay: { normal: 390, link: 330 },
    assistDelay: { normal: 390, link: 330 },
    triggers: 'b11',
    damage: ({ h1 }) => (131 + 2 * h1) * 6 * M1,
  },
  a12: {
    code: 'a12',
    name: '피어스 쓰러스트',
    short: '피어스',
    character: 'alpha',
    skillId: 101000200,
    chainNext: 'a13',
    delay: { normal: 510, link: 300 },
    assistDelay: { normal: 510 },
    triggers: 'b12',
    damage: ({ h1 }) => (185 + 3 * h1) * 6 * M1,
  },
  a13: {
    code: 'a13',
    name: '쉐도우 스트라이크',
    short: '쉐도우',
    character: 'alpha',
    skillId: 101000201,
    delay: { normal: 270 },
    triggers: 'b11',
    damage: ({ h1 }) => ((211 + 4 * h1) * 8 + (334 + 6 * h1)) * M1,
  },
  a21: {
    code: 'a21',
    name: '플래시 어썰터',
    short: '플래시',
    character: 'alpha',
    skillId: 101101200,
    cooldown: 5000,
    chainNext: 'a22',
    delay: { normal: 480, link: 270 },
    assistDelay: { normal: 480, link: 270 },
    triggers: 'b21',
    damage: ({ h2 }) => (160 + 3 * h2) * 5 * M,
  },
  a22: {
    code: 'a22',
    name: '스핀 커터',
    short: '스핀',
    character: 'alpha',
    skillId: 101100200,
    delay: { normal: 270 },
    assistDelay: { normal: 270 },
    triggers: 'b22',
    damage: ({ h2 }) => ((285 + 5 * h2) * 9 + (120 + 3 * h2) * 4) * M,
  },
  a31: ROLLING_CURVE,
  // 벽 근처에서 쓴 롤링 커브: 롤링 어썰터로 연계할 때 딜레이가 600. 나머지는 롤링 커브와 같다.
  // 터닝 드라이브가 부르는 어시스트는 그냥 롤링 커브(a31)로 본다
  a31w: {
    ...ROLLING_CURVE,
    code: 'a31w',
    name: '롤링 커브 (벽)',
    short: '롤커(벽)',
    delay: { normal: 690, link: 600 },
    variantOf: 'a31',
    variantLabel: '벽',
  },
  a32: {
    code: 'a32',
    name: '롤링 어썰터',
    short: '롤썰',
    character: 'alpha',
    skillId: 101110202,
    delay: { normal: 570 },
    assistDelay: { normal: 90 },
    // 쓰자마자 태그되지는 않는다 (사용자 확인). 시간은 재지 않아서 어시스트 딜레이와 같은 90으로 둔다 (사용자 결정, 2026-12-21)
    tagDelay: 90,
    triggers: 'b31',
    damage: ({ h3 }) => ((410 + 4 * h3) * 12 + (330 + 10 * h3) * 4 + (330 + 10 * h3) * 4 * 0.3 * 3) * M,
  },
  a41: {
    code: 'a41',
    name: '윈드 커터',
    short: '윈커',
    character: 'alpha',
    skillId: 101121200,
    cooldown: 15000,
    chainNext: 'a42',
    delay: { normal: 510, link: 240 },
    assistDelay: { normal: 510, link: 240 },
    triggers: 'b41',
    // 소용돌이는 툴팁상 6타지만 바로 연계하면 보통 2타만 맞음
    damage: ({ h1, h4 }) => ((175 + 3 * h4 + 10 + 2 * h1) * 7 + (115 + 2 * h4 + 10 + h1) * 2 * 2) * M,
  },
  a42: {
    code: 'a42',
    name: '윈드 스트라이크',
    short: '윈스',
    character: 'alpha',
    skillId: 101120201,
    chainNext: 'a43',
    delay: { normal: 510, link: 240 },
    assistDelay: { normal: 510, link: 240 },
    triggers: 'b42',
    damage: ({ h1, h4 }) => (235 + 4 * h4 + 2 * h1) * 8 * M,
  },
  a43: {
    code: 'a43',
    name: '스톰 브레이크',
    short: '스톰',
    character: 'alpha',
    skillId: 101120202,
    delay: { normal: 270 },
    assistDelay: { normal: 270 },
    triggers: 'b43',
    // 회오리 2타, 전기 4타 기준
    damage: ({ h1, h4 }) =>
      ((325 + 5 * h4 + 2 * h1) * 10 + (325 + 5 * h4 + 2 * h1) * 4 * 2 + (210 + 4 * h4 + 2 * h1) * 4) * M,
  },
  sfAlpha: {
    ...SHADOW_FLASH_PLANT,
    code: 'sfAlpha',
    name: '쉐도우 플래시-알파 (설치)',
    short: '쉐플α 설치',
    character: 'alpha',
    skillId: 400011098,
    chainNext: 'sfAlpha2',
    delay: { normal: 510, link: 510 },
    damage: () => (650 + 26 * 30) * 6 * 1.6,
  },
  sfAlpha2: {
    code: 'sfAlpha2',
    name: '쉐도우 플래시-알파 (폭파)',
    short: '쉐플α 폭파',
    character: 'alpha',
    skillId: 400011099,
    iconOf: 'sfAlpha',
    variantLabel: '폭',
    detonates: 'sfAlpha',
    egoWeapon: false,
    delay: { normal: 510 },
    damage: () => shadowFlashDamage('sfAlpha'),
  },
  b11: {
    code: 'b11',
    name: '어퍼 슬래시',
    short: '어퍼',
    character: 'beta',
    skillId: 101001100,
    chainNext: 'b12',
    delay: { normal: 630, link: 390 },
    assistDelay: { normal: 630, link: 270 },
    triggers: 'a11',
    damage: ({ h1 }) => (217 + 3 * h1) * 6 * M1,
  },
  b12: {
    code: 'b12',
    name: '파워 스텀프',
    short: '파워',
    character: 'beta',
    skillId: 101000100,
    delay: { normal: 390 },
    assistDelay: { normal: 390 },
    triggers: 'a12',
    damage: ({ h1 }) => (342 + 3 * h1) * 9 * 2 * M1,
  },
  b21: {
    code: 'b21',
    name: '프론트 슬래시',
    short: '프론트',
    character: 'beta',
    skillId: 101101100,
    cooldown: 5000,
    chainNext: 'b22',
    delay: { normal: 510, link: 450 },
    assistDelay: { normal: 510, link: 450 },
    triggers: 'a21',
    damage: ({ h2 }) => (226 + 4 * h2) * 6 * M,
  },
  b22: {
    code: 'b22',
    name: '스로잉 웨폰',
    short: '스로잉',
    character: 'beta',
    skillId: 101100100,
    delay: { normal: 480 },
    assistDelay: { normal: 480 },
    triggers: 'a22',
    assistDamageScale: 0.6,
    // 3회 충돌 기준
    damage: ({ h2 }) => (350 + 7 * h2) * 4 * 3 * M,
  },
  b31: {
    code: 'b31',
    name: '터닝 드라이브',
    short: '터닝',
    character: 'beta',
    skillId: 101111100,
    cooldown: 10000,
    chainNext: 'b32',
    delay: { normal: 480, link: 360 },
    assistDelay: { normal: 480 },
    triggers: 'a31',
    damage: ({ h3 }) => (285 + 6 * h3) * 6 * M,
  },
  b32: {
    code: 'b32',
    name: '휠 윈드',
    short: '휠',
    character: 'beta',
    skillId: 101110101,
    // 키다운 스킬이라 누르는 시간에 따라 딜레이가 달라지지만, 최소값 60으로 고정
    delay: { normal: 60 },
    triggers: 'a32',
    // 1타 기준
    damage: ({ h3 }) => (215 + 5 * h3) * 2 * M,
  },
  b41: {
    code: 'b41',
    name: '기가 크래시',
    short: '기가',
    character: 'beta',
    skillId: 101121100,
    cooldown: 15000,
    chainNext: 'b42',
    delay: { normal: 480, link: 240 },
    assistDelay: { normal: 480, link: 240 },
    triggers: 'a41',
    damage: ({ h1, h4 }) => (240 + 4 * h4 + 2 * h1) * 6 * M,
  },
  b42: {
    code: 'b42',
    name: '점핑 크래시',
    short: '점핑',
    character: 'beta',
    skillId: 101120100,
    chainNext: 'b43',
    delay: { normal: 330, link: 270 },
    assistDelay: { normal: 330, link: 270 },
    triggers: 'a42',
    damage: ({ h1, h4 }) => (200 + 4 * h4 + 2 * h1) * 9 * M,
  },
  b43: {
    code: 'b43',
    name: '어스 브레이크',
    short: '어스',
    character: 'beta',
    skillId: 101120102,
    delay: { normal: 360 },
    assistDelay: { normal: 360 },
    triggers: 'a43',
    // 전기 5타 기준
    damage: ({ h1, h4 }) =>
      ((365 + 6 * h4 + 2 * h1) * 10 + (255 + 5 * h4 + 2 * h1) * 10 + (335 + 5 * h4 + 2 * h1) * 5) * M,
  },
  sfBeta: {
    ...SHADOW_FLASH_PLANT,
    code: 'sfBeta',
    name: '쉐도우 플래시-베타 (설치)',
    short: '쉐플β 설치',
    character: 'beta',
    skillId: 400011100,
    chainNext: 'sfBeta2',
    delay: { normal: 510, link: 510 },
    damage: () => (840 + 34 * 30) * 5 * 1.6,
  },
  sfBeta2: {
    code: 'sfBeta2',
    name: '쉐도우 플래시-베타 (폭파)',
    short: '쉐플β 폭파',
    character: 'beta',
    skillId: 400011101,
    iconOf: 'sfBeta',
    variantLabel: '폭',
    detonates: 'sfBeta',
    egoWeapon: false,
    delay: { normal: 510 },
    damage: () => shadowFlashDamage('sfBeta'),
  },
  sr: {
    // 제로 공용 스킬 (직업 10000): 그때의 본체가 쓴다
    code: 'sr',
    name: '쉐도우 레인',
    short: '쉐레',
    skillId: 100001283,
    // 원래 300초지만 재사용 대기시간을 바로 초기화해서 쓸 수 있으므로 쿨타임 없음(0ms)으로 둔다 (사용자 결정, 2026-12-21)
    // 후딜 동안 조작불능. 3,300ms (사용자 확인, 2026-12-07. 전에는 측정값이 없어 임시 4초)
    delay: { normal: 3300 },
    lockout: true,
    // KMS 389 데이터: 1600% 14타. 강화 코어 60레벨(최종 피해 +120%)로 다른 스킬과 같은 ×2.2
    damage: () => 1600 * 14 * M,
  },
};

export const ALL_SKILLS = Object.values(SKILLS);

export interface BuffDef {
  code: BuffCode;
  name: string;
  short: string;
  /** 게임 내 스킬 ID (아이콘) */
  skillId: number;
  /** 버튼 툴팁 */
  summary: string;
}

/**
 * 쉐도우 플래시 폭파 (KMS 클라이언트 Skill/40001.img, 사용자 확인 2026-12-08):
 * 폭파 510ms 뒤부터 검격 3회(데이터의 dot / s = 3), 알파는 90ms, 베타는 150ms 간격.
 * 검격마다 래피드 타임 1회 (기원 추가 타격은 일으키지 않는다). 쉐도우 플래시 자신의 쿨타임은 5차 스킬이라 줄지 않는다.
 * 피해량 (검격 1회): 알파 (545+20x)% × 15, 베타 (770+30x)% × 12 (30레벨), 쉐도우 플래시 강화 30레벨 최종 데미지 +60%.
 * 버튼으로 켜면 딜 사이클과 별개로 돌게 한다 (사용자 결정): 순서 시작(0ms)에 폭파했다고 보고, 설치는 넣지 않는다.
 * 순서에 넣으면 폭파한 시각부터 같은 간격으로 검격이 나간다.
 */
export const SHADOW_FLASH: Record<ShadowFlash, { hits: number[]; damage: number }> = {
  sfAlpha: { hits: [510, 600, 690], damage: (545 + 20 * 30) * 15 * 1.6 },
  sfBeta: { hits: [510, 660, 810], damage: (770 + 30 * 30) * 12 * 1.6 },
};

/**
 * 에고 웨폰 (KMS 클라이언트 Skill/40001.img, 알파 400011134 / 베타 400011135, 사용자 확인 2026-12-08):
 * 발동 시각(고른 스킬의 시전 시각)부터 알파는 690ms부터 120ms 간격 9회, 베타는 아래 시각에 6회 공격한다.
 * 공격마다 래피드 타임 1회. 알파·베타 재발동 대기시간 14초가 따로 돈다 (재사용 대기시간 감소는 적용하지 않음, 확인 안 됨).
 * 피해량 (공격 1회): 알파 검기 (250+10x)% × 6, 베타 충격 (250+10x)% × 9 (30레벨), 에고 웨폰 강화 30레벨 최종 데미지 +60%.
 * 피해량은 추가 공격에만 표시하고 합계에 넣지 않는다 (사용자 결정).
 */
export const EGO_WEAPON: Record<Character, { hits: number[]; damage: number }> = {
  alpha: { hits: Array.from({ length: 9 }, (_, i) => 690 + 120 * i), damage: (250 + 10 * 30) * 6 * 1.6 },
  beta: { hits: [1260, 1440, 1800, 1980, 2580, 2760], damage: (250 + 10 * 30) * 9 * 1.6 },
};
export const EGO_COOLDOWN = 14000;

/** 에고 웨폰 버튼 툴팁 (알파·베타 한 버튼) */
export const EGO_SUMMARY = [
  '켠 상태에서 타임라인의 스킬(본체·어시스트)을 누르면 그 스킬이 에고 웨폰을 발동시킨 것으로 봄 (다시 누르면 취소)',
  `알파 스킬은 알파 에고 웨폰(690ms부터 120ms 간격 9회), 베타 스킬은 베타 에고 웨폰(${EGO_WEAPON.beta.hits.join('·')}ms 6회)`,
  '재발동 대기시간 14초 (알파·베타 따로)',
  `공격마다 래피드 타임 (모든 스킬 쿨타임 ${RAPID_TIME / 1000}초 감소). 피해량은 추가 공격에만 표시 (합계에 넣지 않음)`,
].join('\n');

/**
 * 초월자 륀느의 기원 (KMS 389 데이터: 버프 400001045, 추가 타격 400001056)
 * - "래피드 타임이 중첩되면 자신의 스킬로 공격한 적에게 #x%의 데미지로 #y번 공격하는 추가 타격이 발생하는 버프 지급"
 * - 추가 타격도 래피드 타임을 발동시키므로(사용자 확인), 버프 중에는 본체 스킬마다 래피드 타임이
 *   쓴 스킬까지 포함해 한 번 더 발동한다고 본다. 추가 타격의 피해량은 넣지 않는다.
 */
export const BUFFS: Record<BuffCode, BuffDef> = {
  rhinne: {
    code: 'rhinne',
    name: '초월자 륀느의 기원',
    short: '기원',
    skillId: 400001045,
    summary: `스킬을 쓸 때마다 래피드 타임이 쓴 스킬까지 포함해 한 번 더 발동 (모든 스킬 쿨타임 ${RAPID_TIME / 1000}초 감소)\n추가 타격 피해량은 넣지 않음`,
  },
  sfAlpha: {
    code: 'sfAlpha',
    name: '쉐도우 플래시-알파',
    short: '쉐플α',
    skillId: 400011098,
    summary: shadowFlashSummary('sfAlpha'),
  },
  sfBeta: {
    code: 'sfBeta',
    name: '쉐도우 플래시-베타',
    short: '쉐플β',
    skillId: 400011100,
    summary: shadowFlashSummary('sfBeta'),
  },
  egoAlpha: {
    code: 'egoAlpha',
    name: '에고 웨폰-알파',
    short: '에고α',
    skillId: 400011134,
    summary: EGO_SUMMARY,
  },
  egoBeta: {
    code: 'egoBeta',
    name: '에고 웨폰-베타',
    short: '에고β',
    skillId: 400011135,
    summary: EGO_SUMMARY,
  },
};

/** 캐릭터의 에고 웨폰 */
export const EGO_CODE: Record<Character, BuffCode> = { alpha: 'egoAlpha', beta: 'egoBeta' };

function shadowFlashSummary(code: ShadowFlash): string {
  const hits = SHADOW_FLASH[code].hits.join('·');
  return `순서와 별개로 시작(0ms)에 폭파: ${hits}ms에 검격, 검격마다 래피드 타임 (모든 스킬 쿨타임 ${RAPID_TIME / 1000}초 감소)\n알파·베타 중 하나만 켤 수 있음. 검격 피해량은 추가 공격에만 표시 (합계에 넣지 않음)`;
}

/** 다른 딜레이 버전이면 원래 스킬, 아니면 그대로. 재사용 대기시간은 원래 스킬 기준으로 센다 */
export const baseSkill = (code: SkillCode): SkillCode => SKILLS[code].variantOf ?? code;

/** 스킬 → 그 스킬이 속한 연계 체인의 첫 스킬 (같은 키). 다른 딜레이 버전은 원래 스킬의 체인 */
export const CHAIN_ROOT = (() => {
  const root = {} as Record<SkillCode, SkillCode>;
  const followers = new Set(ALL_SKILLS.map((s) => s.chainNext));
  for (const s of ALL_SKILLS) {
    if (followers.has(s.code) || s.variantOf) continue;
    for (let code: SkillCode | undefined = s.code; code; code = SKILLS[code].chainNext) root[code] = s.code;
  }
  for (const s of ALL_SKILLS) if (s.variantOf) root[s.code] = root[s.variantOf];
  return root;
})();

export const CHARACTER_NAME: Record<Character, string> = {
  alpha: '알파',
  beta: '베타',
};

/**
 * 팔레트 표시용: 그룹(알파, 베타, 공용) → 연계 체인 → 스킬. 체인 하나가 버튼 하나.
 * 롤링 커브 (벽)은 롤링 커브 옆에 따로 버튼을 둔다 (롤링 어썰터는 두 체인에 모두 있다)
 */
export const PALETTE: SkillCode[][][] = [
  [
    ['a11', 'a12', 'a13'],
    ['a21', 'a22'],
    ['a31', 'a32'],
    ['a31w', 'a32'],
    ['a41', 'a42', 'a43'],
    ['sfAlpha', 'sfAlpha2'],
  ],
  [
    ['b11', 'b12'],
    ['b21', 'b22'],
    ['b31', 'b32'],
    ['b41', 'b42', 'b43'],
    ['sfBeta', 'sfBeta2'],
  ],
  [['sr']],
];

/** 순서에 넣는 쉐도우 플래시 설치인지 */
export const isPlant = (code: SkillCode): code is ShadowFlash => code in SHADOW_FLASH;

/**
 * nextInChain에 넘길 "마지막 스킬". 보통은 순서의 마지막 스킬이지만, 쉐도우 플래시는 설치한 뒤 다른 스킬을 써도
 * 다음이 폭파라서 순서에 마지막으로 나온 이 체인의 스킬을 본다
 */
export function lastForChain(chain: SkillCode[], sequence: SkillCode[]): SkillCode | undefined {
  return isPlant(chain[0]) ? sequence.findLast((c) => chain.includes(c)) : sequence.at(-1);
}

/** 순서에서 i번째 스킬을 뺀다. 쉐도우 플래시 설치면 그 설치의 폭파도 뺀다 (설치 없이는 폭파할 수 없다) */
export function removeSkill(sequence: SkillCode[], i: number): SkillCode[] {
  const code = sequence[i];
  const pair = isPlant(code) ? sequence.findIndex((c, j) => j > i && (c === code || SKILLS[c].detonates === code)) : -1;
  return sequence.filter((c, j) => j !== i && !(j === pair && c !== code));
}

/**
 * 체인 버튼을 눌렀을 때 넣을 스킬. 게임에서 같은 키를 누를 때처럼, 순서의 마지막 스킬이 이 체인에 있고
 * 다음 연계가 있으면 그 연계, 아니면 체인 첫 스킬. 버튼은 상태를 갖지 않고 순서의 마지막 스킬만 본다.
 */
export function nextInChain(chain: SkillCode[], last: SkillCode | undefined): SkillCode {
  const next = last !== undefined && chain.includes(last) ? SKILLS[last].chainNext : undefined;
  return next ?? chain[0];
}

/** 체인 버튼을 Ctrl+클릭했을 때 넣을 스킬들: nextInChain부터 체인 끝까지. 도중까지 넣은 체인이면 남은 연계만 */
export function restOfChain(chain: SkillCode[], last: SkillCode | undefined): SkillCode[] {
  return chain.slice(chain.indexOf(nextInChain(chain, last)));
}

/**
 * 순서에서 i번째 스킬을 뺀다. 그 뒤에 바로 이어지는 연계 스킬(앞 스킬의 다음 연계)도 함께 뺀다:
 * 앞 연계가 없으면 그 연계 스킬을 쓸 수 없기 때문이다
 */
export function removeWithChain(sequence: SkillCode[], i: number): SkillCode[] {
  // 폭파가 바로 뒤에 있지 않은 설치
  if (isPlant(sequence[i])) return removeSkill(sequence, i);
  let end = i + 1;
  while (end < sequence.length && SKILLS[sequence[end - 1]].chainNext === sequence[end]) end++;
  return sequence.toSpliced(i, end - i);
}

/** 순서를 연계로 바로 이어진 스킬끼리 묶는다. 묶음마다 순서에서의 위치를 돌려주고, 연계가 없는 스킬은 혼자 한 묶음 */
export function chainSets(sequence: SkillCode[]): number[][] {
  const sets: number[][] = [];
  sequence.forEach((code, i) => {
    if (i > 0 && SKILLS[sequence[i - 1]].chainNext === code) sets.at(-1)!.push(i);
    else sets.push([i]);
  });
  return sets;
}

/** 순서 끝에 연계로 이어진 스킬 한 세트를 뺀다 (지우기 버튼 Ctrl+클릭). 도중까지 넣은 체인이면 넣은 만큼만 */
export function removeLastChain(sequence: SkillCode[]): SkillCode[] {
  return sequence.slice(0, chainSets(sequence).at(-1)?.[0] ?? 0);
}

export interface Preset {
  name: string;
  skills: SkillCode[];
}

/*
 * 체인 한 개를 한 글자로: 윈 = 윈드 커터 → 윈드 스트라이크 → 스톰 브레이크, 문 = 문 스트라이크 → 피어스 → 쉐도우,
 * 롤 = 롤링 커브 → 롤링 어썰터, 휠 = 터닝 드라이브 → 휠 윈드, 브 = 기가 크래시 → 점핑 크래시 → 어스 브레이크,
 * 어 = 어퍼 슬래시 → 파워 스텀프. 끝의 쉐 = 쉐도우 레인 (쉐레 캔슬)
 * 기 = 기가 크래시 1타, 쉐플 = 쉐도우 플래시 설치 (이미 설치했으면 폭파, appendPreset)
 */
export const PRESETS: Record<Character, Preset[]> = {
  alpha: [
    { name: '윈문윈롤', skills: ['a41', 'a42', 'a43', 'a11', 'a12', 'a13', 'a41', 'a42', 'a43', 'a31', 'a32'] },
    {
      name: '윈문윈문쉐',
      skills: ['a41', 'a42', 'a43', 'a11', 'a12', 'a13', 'a41', 'a42', 'a43', 'a11', 'a12', 'a13', 'sr'],
    },
    // 윈드 커터를 이어 쓰므로 초월자 륀느의 기원 중이어야 기다리지 않는다 (쉐레 3,000ms 시전, 3,360ms 캔슬)
    {
      name: '윈윈윈윈쉐',
      skills: ['a41', 'a42', 'a43', 'a41', 'a42', 'a43', 'a41', 'a42', 'a43', 'a41', 'a42', 'a43', 'sr'],
    },
  ],
  beta: [
    // 기가 크래시 쿨타임 11.69초 이하(고정 3초 + 3% 이상, 또는 고정 4초)에서 두 번째 기가 크래시가 기다리지 않는다
    {
      name: '휠브휠브어',
      skills: ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'b41', 'b42', 'b43', 'b11', 'b12'],
    },
    {
      name: '휠브휠브쉐플',
      skills: ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'b41', 'b42', 'b43', 'sfBeta'],
    },
    // 기가 크래시를 이어 쓰므로 초월자 륀느의 기원 중이어야 기다리지 않는다 (쉐레 3,030ms 시전, 3,120ms 캔슬)
    { name: '휠브브브쉐', skills: ['b31', 'b32', 'b41', 'b42', 'b43', 'b41', 'b42', 'b43', 'b41', 'b42', 'b43', 'sr'] },
    // 터닝 드라이브를 세 번 쓰므로 초월자 륀느의 기원 중이어야 기다리지 않는다 (쉐레 3,120ms 시전, 3,240ms 캔슬)
    {
      name: '휠브휠쉐플휠기쉐',
      skills: ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'sfBeta', 'b31', 'b32', 'b41', 'sr'],
    },
  ],
};

/** 체인을 끝까지 썼을 때의 한 글자 (체인 첫 스킬 기준) */
const CHAIN_TERM: Partial<Record<SkillCode, string>> = {
  a11: '문',
  a21: '플',
  a31: '롤',
  a41: '윈',
  b11: '어',
  b21: '스',
  b31: '휠',
  b41: '브',
};

/** 체인을 도중까지만 썼을 때 따로 부르는 말 (마지막으로 쓴 스킬 기준). 없으면 "롤1타"처럼 친 수를 붙인다 */
const PARTIAL_TERM: Partial<Record<SkillCode, string>> = { a12: '문피', b21: '프', b41: '기', b42: '점' };

/** 체인과 상관없이 하나씩 부르는 스킬. 쉐도우 플래시는 설치와 폭파를 구분하지 않는다 (사용자 결정, 2026-12-21) */
const SINGLE_TERM: Partial<Record<SkillCode, string>> = {
  sfAlpha: '쉐플',
  sfBeta: '쉐플',
  sfAlpha2: '쉐플',
  sfBeta2: '쉐플',
  sr: '쉐',
};

/** 1태그의 스킬을 사이클 용어로 (예: 윈문윈문쉐). 프리셋 이름과 같은 표기 */
export function cycleTerm(skills: SkillCode[]): string {
  let term = '';
  for (let i = 0; i < skills.length; i++) {
    const first = skills[i];
    const letter = CHAIN_TERM[baseSkill(first)];
    if (letter === undefined) {
      // 체인 중간부터 시작하는 스킬은 스킬 이름으로
      term += SINGLE_TERM[first] ?? SKILLS[first].short;
      continue;
    }
    let count = 1;
    while (i + 1 < skills.length && SKILLS[skills[i]].chainNext === skills[i + 1]) {
      i++;
      count++;
    }
    const last = skills[i];
    term += SKILLS[last].chainNext === undefined ? letter : (PARTIAL_TERM[last] ?? `${letter}${count}타`);
  }
  return term;
}

/** 순서 끝에 프리셋을 붙인다. 쉐도우 플래시는 팔레트 버튼처럼, 이미 설치한 상태면 설치 대신 폭파를 넣는다 */
export function appendPreset(sequence: SkillCode[], preset: Preset): SkillCode[] {
  const next = [...sequence];
  for (const code of preset.skills) {
    const chain = isPlant(code) ? [code, SKILLS[code].chainNext!] : undefined;
    next.push(chain ? nextInChain(chain, lastForChain(chain, next)) : code);
  }
  return next;
}
