import { describe, expect, it } from 'vitest';
import { DEFAULT_OPTIONS, simulate } from './engine.ts';
import {
  actionDamage,
  chainUnits,
  rotationDps,
  enumerateCycles,
  evalCycle,
  cycleLabel,
  searchRotations,
  steadyRotation,
} from './search.ts';
import type { SkillCode } from './types.ts';

const MUN3: SkillCode[] = ['a11', 'a12', 'a13', 'a11', 'a12', 'a13', 'a11', 'a12', 'a13'];
const WHEEL: SkillCode[] = ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'b21', 'b22'];
/** 재사용 대기시간 감소 없음 (기본 설정은 고정 3초 + 6%) */
const NO_CD = { ...DEFAULT_OPTIONS, cooldownReduction: 0, cooldownPercent: 0 };

describe('1태그 만들기', () => {
  it('체인 앞부분 단위', () => {
    expect(chainUnits('alpha').map((u) => u.skills.join(' '))).toEqual([
      'a11',
      'a11 a12',
      'a11 a12 a13',
      'a21',
      'a21 a22',
      'a31',
      'a31 a32',
      'a41',
      'a41 a42',
      'a41 a42 a43',
    ]);
    expect(chainUnits('beta')).toHaveLength(9);
  });

  it('끝까지 쓰지 않은 체인은 바로 다시 시작하지 않는다', () => {
    const cycles = enumerateCycles('alpha', 1500).map((p) => p.skills.join(' '));
    expect(cycles).toContain('a11 a12 a13 a11');
    expect(cycles).not.toContain('a11 a11');
  });

  it('쿨타임이 덜 돈 스킬은 쓰지 않는다', () => {
    const cycles = enumerateCycles('alpha', 3000, NO_CD).map((p) => p.skills.join(' '));
    // 롤링 커브 10초: 같은 체인의 롤링 어썰터는 줄여 주지 않고, 다른 스킬 두 번(10.4초)이면 돈다
    expect(cycles).not.toContain('a31 a32 a31');
    expect(cycles).not.toContain('a31 a32 a11 a31');
    expect(cycles).toContain('a31 a32 a11 a12 a31');
    // 윈드 커터 15초: 다른 스킬 세 번(15.6초)
    expect(cycles).not.toContain('a41 a42 a43 a41');
    expect(cycles).not.toContain('a41 a42 a43 a11 a12 a41');
    expect(cycles).toContain('a41 a42 a43 a11 a12 a13 a41');
  });

  it('초월자 륀느의 기원 중에는 윈윈스·기가 크래시를 쿨타임 없이 이어 쓰는 1태그도 만든다', () => {
    const o = { ...DEFAULT_OPTIONS, rhinne: true };
    const alpha = enumerateCycles('alpha', 3000, o).map((p) => p.skills.join(' '));
    expect(alpha).toContain('a41 a42 a43 a41 a42 a43 a41 a42 a43');
    const beta = enumerateCycles('beta', 3000, o).map((p) => p.skills.join(' '));
    expect(beta).toContain('b41 b42 b43 b41 b42 b43');
  });

  it('maxWait을 주면 그 시간까지 쿨타임을 기다리는 1태그도 만든다', () => {
    const o = { ...NO_CD, cooldownReduction: 3 };
    const seq = 'b31 b32 b41 b42 b43 b31 b32 b41 b42 b43 b11 b12';
    const find = (maxWait: number) => enumerateCycles('beta', 3300, o, maxWait).find((p) => p.skills.join(' ') === seq);
    // 고정 3초: 기가 크래시 12초, 두 번째 기가 크래시는 310ms 기다린다
    expect(find(0)).toBeUndefined();
    expect(find(300)).toBeUndefined();
    const p = find(400)!;
    expect([p.wait, p.lastStart]).toEqual([310, 3280]);
    const r = simulate({ sequence: seq.split(' ') as SkillCode[], options: o });
    expect(r.actions.filter((a) => a.role === 'main').at(-1)!.start).toBe(p.lastStart);
  });

  it('꼬리를 받은 1태그 평가는 앞 태그까지 시뮬레이션한 두 번째 태그와 같다', () => {
    const alpha = enumerateCycles('alpha', 3300);
    const beta = enumerateCycles('beta', 3300);
    for (let i = 0; i < alpha.length; i += 997) {
      const a = alpha[i];
      const b = beta[(i * 7) % beta.length];
      const r = simulate({ sequence: [...a.skills, ...b.skills], options: DEFAULT_OPTIONS });
      const [p1, p2] = r.cycles;
      const ea = evalCycle(a.skills, DEFAULT_OPTIONS.firstAssistDelay);
      expect([ea.duration, ea.lastStart]).toEqual([p1.tagOut - p1.start, a.lastStart]);
      // 꼬리: 다음 태그 첫 어시스트 전 대기가 끝나는 시각
      const wait = r.actions.find((x) => x.cycle === 2 && x.role === 'wait')!;
      expect(ea.tail).toBe(wait.naturalEnd - p2.start);
      const eb = evalCycle(b.skills, ea.tail);
      expect(eb.duration).toBe(p2.tagOut - p2.start);
      const damage2 = r.actions.filter((x) => x.cycle === 2).reduce((s, x) => s + x.damage, 0);
      expect(eb.damage).toBeCloseTo(damage2, 6);
    }
  });

  it('1태그 길이는 들어오는 꼬리와 상관없지만, 피해량은 달라질 수 있다', () => {
    // 첫 어시스트가 밀리면 태그로 끊기는 어시스트가 달라진다 (끊긴 어시스트를 진행 비율만큼 셀 때)
    const fresh = evalCycle(WHEEL, 60, DEFAULT_OPTIONS, 'linear');
    const delayed = evalCycle(WHEEL, 690, DEFAULT_OPTIONS, 'linear');
    expect([fresh.duration, delayed.duration]).toEqual([3120, 3120]);
    expect(delayed.damage).toBeLessThan(fresh.damage);
  });
});

describe('사이클 평가', () => {
  it('두 태그 사이클의 정상 상태는 전체 시뮬레이션과 같다', () => {
    const steady = steadyRotation([MUN3, WHEEL]);
    const c = rotationDps([MUN3, WHEEL]);
    expect(steady.duration).toBe(c.duration);
    expect(steady.damage).toBeCloseTo(c.damage, 6);
    // 정상 상태에서 각 태그의 들어오는 꼬리는 앞 태그가 남긴 꼬리
    const [a, b] = steady.steps;
    expect([b.tailIn, a.tailIn]).toEqual([a.tail, b.tail]);
  });

  it('탐색한 사이클은 앞 태그의 꼬리를 다음 태그가 받는다', () => {
    const r = searchRotations(1500, DEFAULT_OPTIONS, 'full', 3);
    for (const c of [r.best, ...r.topPairs]) {
      c.steps.forEach((s, i) => expect(s.tailIn).toBe(c.steps.at(i - 1)!.tail));
      expect(c.dps).toBeCloseTo(steadyRotation(c.steps.map((s) => s.cycle.skills)).dps, 6);
    }
  });

  it('끊긴 어시스트를 진행 비율로 세면 피해량이 줄어든다', () => {
    const r = simulate({ sequence: WHEEL, options: DEFAULT_OPTIONS });
    const canceled = r.actions.find((x) => x.role === 'assist' && x.canceled)!;
    expect(actionDamage(canceled, 'full')).toBe(canceled.damage);
    expect(actionDamage(canceled, 'linear')).toBeCloseTo(
      (canceled.damage * (canceled.end - canceled.start)) / (canceled.naturalEnd - canceled.start),
      6,
    );
    expect(rotationDps([MUN3, WHEEL], DEFAULT_OPTIONS, 'linear').dps).toBeLessThan(rotationDps([MUN3, WHEEL]).dps);
  });

  it('1태그 이름', () => {
    expect(cycleLabel(WHEEL)).toBe('터닝→휠 / 기가→점핑→어스 / 터닝→휠 / 프론트→스로잉');
  });
});
