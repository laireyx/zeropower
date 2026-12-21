import { describe, expect, it } from 'vitest';
import {
  appendPreset,
  baseSkill,
  CHAIN_ROOT,
  chainSets,
  cycleTerm,
  lastForChain,
  nextInChain,
  PALETTE,
  PRESETS,
  removeLastChain,
  removeSkill,
  removeWithChain,
  restOfChain,
  SKILLS,
} from './skills.ts';
import type { ShadowFlash, SkillCode } from './types.ts';

// 디시 제로파워 갤 3718 딜레이 & 계수표 (2026.09.17, 5차·6차 마스터 기준)
const TABLE: Record<Exclude<SkillCode, 'sr' | ShadowFlash | 'sfAlpha2' | 'sfBeta2'>, number> = {
  a11: 3208.8,
  a12: 4620,
  a13: 8853.6,
  a21: 2750,
  a22: 10461,
  a31: 19382,
  a31w: 19382,
  a32: 24525.6, // 롤링 커브 (벽)은 롤링 커브와 같은 스킬
  a41: 7051,
  a42: 7304,
  a43: 24618,
  b11: 5157.6,
  b12: 21772.8,
  b21: 4567.2,
  b22: 14784,
  b31: 6138,
  b32: 1606,
  b41: 5544,
  b42: 7524,
  b43: 29535,
};

const MAX = { h1: 30, h2: 30, h3: 30, h4: 30 };

describe('피해량', () => {
  it.each(Object.entries(TABLE))('%s는 HEXA 30레벨에서 계수표와 같다', (code, value) => {
    expect(SKILLS[code as SkillCode].damage(MAX)).toBeCloseTo(value, 6);
  });

  it('쉐도우 레인은 1600% 14타에 강화 60레벨(×2.2)', () => {
    expect(SKILLS.sr.damage(MAX)).toBeCloseTo(49280, 6);
  });

  it('쉐도우 플래시는 30레벨에 강화 30레벨(×1.6), 폭파는 검격 3회', () => {
    expect(SKILLS.sfAlpha.damage(MAX)).toBeCloseTo(1430 * 6 * 1.6, 6);
    expect(SKILLS.sfAlpha2.damage(MAX)).toBeCloseTo(1145 * 15 * 3 * 1.6, 6);
    expect(SKILLS.sfBeta.damage(MAX)).toBeCloseTo(1860 * 5 * 1.6, 6);
    expect(SKILLS.sfBeta2.damage(MAX)).toBeCloseTo(1670 * 12 * 3 * 1.6, 6);
  });

  it('스로잉 웨폰 어시스트는 0.6배', () => {
    const def = SKILLS.b22;
    expect(def.damage(MAX) * def.assistDamageScale!).toBeCloseTo(8870.4, 6);
  });

  it('플래시 어썰터 계열 1레벨 값이 계수표와 같다', () => {
    const lv1 = { ...MAX, h2: 1 };
    expect(SKILLS.a21.damage(lv1)).toBeCloseTo(1793, 6);
    expect(SKILLS.a22.damage(lv1)).toBeCloseTo(6824.4, 6);
    expect(SKILLS.b21.damage(lv1)).toBeCloseTo(3036, 6);
    expect(SKILLS.b22.damage(lv1)).toBeCloseTo(9424.8, 6);
  });
});

describe('스킬 데이터', () => {
  it('어시스트로 나가는 스킬은 상대 캐릭터 스킬이고 어시스트 딜레이가 있다', () => {
    for (const def of Object.values(SKILLS)) {
      if (def.triggers === undefined) continue;
      const assist = SKILLS[def.triggers];
      expect(assist.character).toBeDefined();
      expect(assist.character).not.toBe(def.character);
      expect(assist.assistDelay).toBeDefined();
    }
    // 쉐도우 레인과 쉐도우 플래시만 어시스트를 부르지 않는다
    expect(
      Object.values(SKILLS)
        .filter((s) => !s.triggers)
        .map((s) => s.code),
    ).toEqual(['sfAlpha', 'sfAlpha2', 'sfBeta', 'sfBeta2', 'sr']);
  });

  it('팔레트에 모든 스킬이 있고, 체인 버튼은 첫 스킬로 하나씩이다', () => {
    const chains = PALETTE.flat();
    expect(new Set(chains.flat())).toEqual(new Set(Object.keys(SKILLS)));
    const firsts = chains.map((c) => c[0]);
    expect(new Set(firsts).size).toBe(firsts.length);
    // 롤링 어썰터만 두 체인(롤링 커브, 롤링 커브 (벽))에 있다
    expect(chains.filter((c) => c.includes('a32')).map((c) => c[0])).toEqual(['a31', 'a31w']);
  });

  it('다른 딜레이 버전은 원래 스킬과 같은 체인으로 본다', () => {
    expect([CHAIN_ROOT.a31w, CHAIN_ROOT.a32, baseSkill('a31w'), baseSkill('a32')]).toEqual([
      'a31',
      'a31',
      'a31',
      'a32',
    ]);
    const { a31, a31w } = SKILLS;
    expect([a31w.cooldown, a31w.triggers, a31w.delay.link]).toEqual([a31.cooldown, a31.triggers, 600]);
  });
});

describe('체인 버튼', () => {
  it('마지막 스킬이 같은 체인이면 다음 연계, 아니면 체인 첫 스킬', () => {
    const mun: SkillCode[] = ['a11', 'a12', 'a13'];
    expect(nextInChain(mun, undefined)).toBe('a11');
    expect(nextInChain(mun, 'a11')).toBe('a12');
    expect(nextInChain(mun, 'a12')).toBe('a13');
    // 체인 끝까지 썼으면 처음부터
    expect(nextInChain(mun, 'a13')).toBe('a11');
    // 다른 체인 스킬 뒤
    expect(nextInChain(mun, 'a41')).toBe('a11');
    expect(nextInChain(['b31', 'b32'], 'b31')).toBe('b32');
    // 롤링 커브 (벽) 버튼: 롤링 커브 뒤에서는 연계가 아니라 롤링 커브 (벽)부터
    expect(nextInChain(['a31w', 'a32'], 'a31')).toBe('a31w');
    expect(nextInChain(['a31w', 'a32'], 'a31w')).toBe('a32');
  });

  it('Ctrl+클릭은 다음 연계부터 체인 끝까지', () => {
    const mun: SkillCode[] = ['a11', 'a12', 'a13'];
    expect(restOfChain(mun, undefined)).toEqual(mun);
    expect(restOfChain(mun, 'a41')).toEqual(mun);
    // 도중까지 넣었으면 남은 연계만
    expect(restOfChain(mun, 'a11')).toEqual(['a12', 'a13']);
    expect(restOfChain(mun, 'a12')).toEqual(['a13']);
    // 체인 끝까지 썼으면 처음부터 다시
    expect(restOfChain(mun, 'a13')).toEqual(mun);
    expect(restOfChain(['a31w', 'a32'], 'a31')).toEqual(['a31w', 'a32']);
    expect(restOfChain(['sr'], 'sr')).toEqual(['sr']);
  });

  it('순서를 연계로 이어진 세트로 묶는다', () => {
    expect(chainSets([])).toEqual([]);
    expect(chainSets(['a11', 'a12', 'a13', 'a11', 'a12', 'sr'])).toEqual([[0, 1, 2], [3, 4], [5]]);
    expect(chainSets(['a31', 'a31w', 'a32'])).toEqual([[0], [1, 2]]);
    // 떨어진 설치와 폭파는 따로
    expect(chainSets(['sfAlpha', 'a11', 'sfAlpha2', 'sfAlpha', 'sfAlpha2'])).toEqual([[0], [1], [2], [3, 4]]);
  });

  it('지우기 Ctrl+클릭은 끝에 이어진 연계 한 세트를 지운다', () => {
    expect(removeLastChain(['a41', 'a11', 'a12', 'a13'])).toEqual(['a41']);
    // 같은 체인을 이어 썼으면 마지막 세트만
    expect(removeLastChain(['a11', 'a12', 'a13', 'a11', 'a12', 'a13'])).toEqual(['a11', 'a12', 'a13']);
    // 도중까지 넣은 체인은 넣은 만큼만
    expect(removeLastChain(['a11', 'a12', 'a13', 'a11', 'a12'])).toEqual(['a11', 'a12', 'a13']);
    expect(removeLastChain(['a11', 'a31w', 'a32'])).toEqual(['a11']);
    expect(removeLastChain(['a11', 'a12', 'sr'])).toEqual(['a11', 'a12']);
    // 설치와 떨어진 폭파는 폭파만
    expect(removeLastChain(['sfAlpha', 'a11', 'sfAlpha2'])).toEqual(['sfAlpha', 'a11']);
    expect(removeLastChain(['a11'])).toEqual([]);
    expect(removeLastChain([])).toEqual([]);
  });
});

describe('쉐도우 플래시 버튼', () => {
  const chain: SkillCode[] = ['sfAlpha', 'sfAlpha2'];
  const next = (seq: SkillCode[]) => nextInChain(chain, lastForChain(chain, seq));

  it('설치한 뒤 다른 스킬을 써도 다음은 폭파, 폭파한 뒤에는 설치', () => {
    expect(next(['a11'])).toBe('sfAlpha');
    expect(next(['sfAlpha', 'a11'])).toBe('sfAlpha2');
    expect(next(['sfAlpha', 'a11', 'b11', 'sfBeta'])).toBe('sfAlpha2');
    expect(next(['sfAlpha', 'a11', 'sfAlpha2', 'a11'])).toBe('sfAlpha');
  });

  it('설치를 지우면 그 설치의 폭파도 지우고, 폭파만 지울 수도 있다', () => {
    const seq: SkillCode[] = ['sfAlpha', 'a11', 'sfAlpha2', 'sfAlpha', 'sfAlpha2'];
    expect(removeSkill(seq, 0)).toEqual(['a11', 'sfAlpha', 'sfAlpha2']);
    expect(removeWithChain(seq, 0)).toEqual(['a11', 'sfAlpha', 'sfAlpha2']);
    expect(removeWithChain(seq, 3)).toEqual(['sfAlpha', 'a11', 'sfAlpha2']);
    expect(removeSkill(seq, 2)).toEqual(['sfAlpha', 'a11', 'sfAlpha', 'sfAlpha2']);
    expect(removeSkill(['sfAlpha', 'sfAlpha', 'sfAlpha2'], 0)).toEqual(['sfAlpha', 'sfAlpha2']);
  });
});

describe('프리셋', () => {
  it('쉐도우 플래시는 이미 설치했으면 폭파로 들어간다', () => {
    const wheel = PRESETS.beta.find((p) => p.name === '휠브휠브쉐플')!;
    const rain = PRESETS.beta.find((p) => p.name === '휠브휠쉐플휠기쉐')!;
    const seq = [wheel, PRESETS.alpha[0], rain, wheel].reduce<SkillCode[]>(appendPreset, []);
    expect(seq.filter((c) => c.startsWith('sf'))).toEqual(['sfBeta', 'sfBeta2', 'sfBeta']);
  });
});

describe('사이클 용어', () => {
  it('프리셋의 용어는 프리셋 이름과 같다', () => {
    for (const p of [...PRESETS.alpha, ...PRESETS.beta]) expect(cycleTerm(p.skills)).toBe(p.name);
  });

  it.each<[string, SkillCode[]]>([
    ['휠브휠스', ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'b21', 'b22']],
    ['윈플문피', ['a41', 'a42', 'a43', 'a21', 'a22', 'a11', 'a12']],
    // 롤링 커브 (벽)도 같은 스킬
    ['롤롤1타윈1타윈2타', ['a31w', 'a32', 'a31w', 'a41', 'a41', 'a42']],
    ['문1타프기점휠1타', ['a11', 'b21', 'b41', 'b41', 'b42', 'b31']],
    ['쉐플문쉐플', ['sfAlpha', 'a11', 'a12', 'a13', 'sfAlpha2']],
    ['쉐플쉐플', ['sfBeta', 'sfBeta2']],
    // 앞 연계 없이 체인 중간부터 시작하는 스킬
    ['문1타쉐도우', ['a11', 'a13']],
  ])('%s', (term, skills) => {
    expect(cycleTerm(skills)).toBe(term);
  });
});

describe('removeWithChain', () => {
  const seq: SkillCode[] = ['a11', 'a12', 'a13', 'a11', 'a31w', 'a32', 'b31'];

  it('연계 중간 스킬을 지우면 뒤에 이어진 연계 스킬도 지운다', () => {
    expect(removeWithChain(seq, 1)).toEqual(['a11', 'a11', 'a31w', 'a32', 'b31']);
    expect(removeWithChain(seq, 0)).toEqual(['a11', 'a31w', 'a32', 'b31']);
    expect(removeWithChain(seq, 4)).toEqual(['a11', 'a12', 'a13', 'a11', 'b31']);
  });

  it('연계의 마지막 스킬이나 연계가 없는 스킬은 그것만 지운다', () => {
    expect(removeWithChain(seq, 2)).toEqual(['a11', 'a12', 'a11', 'a31w', 'a32', 'b31']);
    expect(removeWithChain(seq, 3)).toEqual(['a11', 'a12', 'a13', 'a31w', 'a32', 'b31']);
    expect(removeWithChain(seq, 6)).toEqual(['a11', 'a12', 'a13', 'a11', 'a31w', 'a32']);
  });
});
