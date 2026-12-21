import { describe, expect, it } from 'vitest';
import { applySkillUse, DEFAULT_OPTIONS, reducedCooldown, resolveCharacters, simulate } from './engine.ts';
import type { Character, SimOptions, SimResult, SkillCode, TimelineAction } from './types.ts';

const MUN3: SkillCode[] = ['a11', 'a12', 'a13', 'a11', 'a12', 'a13', 'a11', 'a12', 'a13'];
const WHEEL: SkillCode[] = ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'b21', 'b22'];
/** 태그 가능(3240)보다 마지막 윈드 스트라이크(3300 시전, 3810 종료)가 늦은 알파 */
const LATE: SkillCode[] = ['a11', 'a21', 'a11', 'a21', 'a11', 'a12', 'a21', 'a41', 'a42'];
/** 윈윈스 ×1 */
const WWS: SkillCode[] = ['a41', 'a42', 'a43'];

/** 테스트의 시각은 재사용 대기시간 감소 없이 계산한다 (기본 설정은 고정 3초 + 6%) */
const BASE: SimOptions = { ...DEFAULT_OPTIONS, cooldownReduction: 0, cooldownPercent: 0 };

function run(sequence: SkillCode[], options: Partial<SimOptions> = {}): SimResult {
  return simulate({ sequence, options: { ...BASE, ...options } });
}

function pick(r: SimResult, role: TimelineAction['role'], cycle?: number, character?: Character) {
  return r.actions.filter(
    (a) =>
      a.role === role &&
      (cycle === undefined || a.cycle === cycle) &&
      (character === undefined || a.character === character),
  );
}

const spans = (actions: TimelineAction[]) => actions.map((a) => [a.skill, a.start, a.end]);

describe('본체 딜레이', () => {
  it('다음 스킬이 같은 체인의 다음 스킬일 때만 연계 딜레이를 쓴다', () => {
    const r = run(['a11', 'a12', 'a13', 'a11', 'a41']);
    expect(spans(pick(r, 'main'))).toEqual([
      ['a11', 0, 330],
      ['a12', 330, 630],
      ['a13', 630, 900],
      ['a11', 900, 1290], // 다음이 피어스가 아니라서 일반 390
      ['a41', 1290, 1800],
    ]);
  });

  it('휠 윈드는 60ms, 롤링 커브 (벽)은 롤링 어썰터로 600ms에 연계한다', () => {
    const wheel = run(['b31', 'b32', 'b11']);
    expect(pick(wheel, 'main').map((a) => a.end - a.start)).toEqual([360, 60, 630]);

    expect(pick(run(['a31', 'a32']), 'main')[0].end).toBe(690);
    const wall = run(['a31w', 'a32']);
    expect(pick(wall, 'main').map((a) => [a.skill, a.start, a.end])).toEqual([
      ['a31w', 0, 600],
      ['a32', 600, 1170],
    ]);
    // 어시스트는 롤링 커브와 같이 터닝 드라이브
    expect(pick(wall, 'assist')[0].skill).toBe('b31');
  });

  it('롤링 커브 (벽)은 롤링 커브와 재사용 대기시간을 같이 쓴다', () => {
    // 같은 체인(롤링 어썰터)은 래피드 타임으로 줄이지 않는다: 10000까지 기다림
    expect(pick(run(['a31', 'a32', 'a31w']), 'main')[2].start).toBe(10000);
    // 다른 체인(문 스트라이크)은 래피드 타임으로 줄인다: 10000 - 5200
    expect(pick(run(['a31w', 'a11', 'a31']), 'main')[2].start).toBe(4800);
  });
});

describe('1태그와 태그 시각', () => {
  it('캐릭터가 바뀌는 곳에서 태그한다', () => {
    const r = run([...MUN3, ...WHEEL, 'a11']);
    expect(r.cycles.map((p) => [p.main, p.firstIndex, p.skillCount])).toEqual([
      ['alpha', 0, 9],
      ['beta', 9, 9],
      ['alpha', 18, 1],
    ]);
  });

  it('태그 가능 상태: 태그 쿨타임(3120)이 끝날 때 진행 중인 어시스트가 있으면 그것이 끝날 때 (사용자 확인: 문피쉐 ×3)', () => {
    const wheel = run(WHEEL);
    expect(wheel.cycles[0]).toMatchObject({ tagAvailable: 3120, tagOut: 3120 });
    expect(wheel.cycles[0].tagBlockedBy).toBeUndefined();
    // 문피쉐 ×3: 마지막 쉐도우 스트라이크(2430)가 부른 어퍼 슬래시 어시스트(2790–3420)가 끝나는 3420에 태그 (실측 3,420ms쯤)
    const mun = run(MUN3);
    const last = pick(mun, 'assist').at(-1)!;
    expect(last).toMatchObject({ skill: 'b11', start: 2790, end: 3420, naturalEnd: 3420, cutByTag: false });
    expect(mun.cycles[0]).toMatchObject({ tagAvailable: 3420, tagBlockedBy: last.id, tagOut: 3420 });
  });

  it('상대 스킬을 쓸 수 있는 가장 이른 시각: 마지막 스킬 시전 시각과 태그 가능 시각 중 늦은 쪽', () => {
    // 어퍼 슬래시 2640 시전, 태그 가능 3120이 더 늦어 그때 태그
    const upper = run([...WHEEL, 'b11']);
    expect([upper.cycles[0].lastCast, upper.duration]).toEqual([2640, 3120]);
    // 태그 가능 3240 (프론트 슬래시 어시스트 2730–3240), 마지막 윈드 스트라이크는 3300에 나가서 그때 태그
    const late = run(LATE);
    expect([late.cycles[0].tagAvailable, late.cycles[0].lastCast, late.duration]).toEqual([3240, 3300, 3300]);
  });

  it('길이는 마지막 태그 뒤에 태그할 수 있는 시각', () => {
    const r = run([...MUN3, ...WHEEL]);
    expect(r.cycles.map((p) => [p.start, p.tagOut])).toEqual([
      [0, 3420],
      [3420, 6540],
    ]);
    expect(r.duration).toBe(6540);
  });
});

describe('어시스트 큐', () => {
  it('휠브휠스: 롤링 커브 어시스트가 큐 넘침으로 캔슬되고 롤링 어썰터가 이어진다', () => {
    const r = run(WHEEL);
    expect(pick(r, 'main').map((a) => a.start)).toEqual([0, 360, 420, 660, 930, 1290, 1650, 1710, 2160]);
    const assists = pick(r, 'assist');
    expect(spans(assists)).toEqual([
      ['a31', 60, 420],
      ['a32', 420, 510],
      ['a41', 510, 750], // 윈드 스트라이크로 연계 (240)
      ['a42', 750, 990],
      ['a43', 990, 1260],
      ['a31', 1290, 1710],
      ['a32', 1710, 1800],
      ['a21', 1800, 2160], // 연계 가능 시각은 2070이지만 스핀 커터가 2160에 들어옴
      ['a22', 2160, 2430],
    ]);
    expect(assists.map((a) => a.canceled)).toEqual([true, false, false, false, false, true, false, false, false]);
  });

  it('어시스트도 체인의 다음 스킬이면 연계 딜레이 뒤에 나간다', () => {
    const r = run(['a41', 'a42']);
    expect(spans(pick(r, 'assist'))).toEqual([
      ['b41', 60, 300],
      ['b42', 300, 630],
    ]);
  });

  it('어시스트는 그것을 부른 본체 스킬보다 먼저 시작하지 않는다', () => {
    const cases: SkillCode[][] = [
      ['b21', 'b21', 'b21'],
      ['b11', 'b11', 'b12', 'b21'],
      [...MUN3, ...WHEEL],
      ['a41', 'a42', 'a43', 'a31', 'a32', 'a21', 'a22', ...WHEEL, 'a11'],
    ];
    for (const sequence of cases) {
      const r = run(sequence);
      const byId = new Map(r.actions.map((a) => [a.id, a]));
      for (const a of pick(r, 'assist')) {
        expect(a.start).toBeGreaterThanOrEqual(byId.get(a.triggeredBy!)!.start);
      }
    }
  });
});

describe('태그 직전 스킬', () => {
  // 베타의 마지막 어퍼 슬래시: 2640 시전, 3270 종료. 태그는 3030
  const beta: SkillCode[] = [...WHEEL, 'b11'];

  it('본체 줄에서는 태그 시각에 끝나고, 남은 딜레이는 어시스트 쪽 대기로 이어진다', () => {
    const r = run([...beta, 'a11']);
    const preTag = pick(r, 'main', 1).at(-1)!;
    expect([preTag.skill, preTag.end, preTag.naturalEnd]).toEqual(['b11', 3120, 3270]);
    const wait = pick(r, 'wait', 2)[0];
    expect([wait.skill, wait.start, wait.end, wait.refAction]).toEqual(['b11', 3120, 3270, preTag.id]);
  });

  it('첫 어시스트는 태그 직전 스킬의 딜레이가 끝날 때까지 밀린다', () => {
    const r = run([...beta, 'a11']);
    expect(spans(pick(r, 'assist', 2))).toEqual([['b11', 3270, 3900]]);
  });

  it('큐가 넘치면 태그 직전 스킬의 딜레이가 캔슬된다', () => {
    // 알파 마지막 윈드 스트라이크: 3300 시전, 3810 종료. 태그는 3300
    const r = run([...LATE, 'b31', 'b32', 'b11']);
    const wait = pick(r, 'wait', 2)[0];
    expect([wait.skill, wait.start, wait.end, wait.naturalEnd, wait.canceled]).toEqual(['a42', 3300, 3660, 3810, true]);
    expect(spans(pick(r, 'assist', 2))).toEqual([
      ['a31', 3660, 3720],
      ['a32', 3720, 3810],
      ['a11', 3810, 4200],
    ]);
  });

  it('나갈 차례가 어시스트 구간 끝보다 늦은 큐의 스킬은 구간 끝에 사라진다', () => {
    // 어시스트 구간이 200ms(3120–3320)면, 3120에 큐에 들어간 문 스트라이크는 롤링 커브가 끝나는 3390 차례라 3320에 사라진다
    const r = run([...MUN3, 'a31', 'b11'], { assistDuration: 200 });
    expect(pick(r, 'assist', 2)).toEqual([]);
    expect(r.dropped).toMatchObject([{ skill: 'a11', wouldStart: 3390, reason: 'expired', at: 3320 }]);
  });

  it('세 번째 태그의 첫 어시스트는 두 번째 태그 마지막 스킬을 기다린다', () => {
    // 베타 마지막 파워 스텀프: 6150 시전, 6540 종료. 다음 태그는 태그 가능 6240.
    // 어시스트 가능 시간 3,000ms 기준: 기본값(3,060ms)이면 파워 스텀프(2태그 시작 + 3,030)가 피어스 어시스트(6150–6660)를
    // 불러 태그가 6660으로 밀리고, 첫 어시스트를 기다리는 모양이 안 나온다
    const r = run(['a31', ...WHEEL, 'b11', 'b12', 'a31'], { assistDuration: 3000 });
    expect(r.cycles[2].start).toBe(6240);
    expect(pick(r, 'assist', 3)[0].start).toBe(6540);
  });
});

describe('재사용 대기시간', () => {
  it('쿨타임이 덜 돈 스킬은 돌 때까지 기다린다', () => {
    const r = run(['a41', 'a42', 'a43', 'a41']);
    const last = pick(r, 'main').at(-1)!;
    // 같은 체인의 윈드 스트라이크·스톰 브레이크는 래피드 타임으로 윈드 커터 쿨타임을 줄이지 않는다
    expect([last.start, last.cooldownWait]).toEqual([15000, 14250]);
    expect(
      pick(r, 'main')
        .slice(0, 3)
        .every((a) => a.cooldownWait === undefined),
    ).toBe(true);
  });

  it('다른 체인 스킬을 쓸 때마다 래피드 타임으로 5.2초씩 준다', () => {
    // 윈드 커터 0 → 15000. 문 스트라이크(750) 9800, 플래시 어썰터(1140) 4600. 다음 윈드 커터는 1620 → 4600까지 대기
    const r = run(['a41', 'a42', 'a43', 'a11', 'a21', 'a41']);
    expect(pick(r, 'main').at(-1)!.cooldownWait).toBe(4600 - 1620);
    // 피어스 쓰러스트도 문 스트라이크와 다른 스킬이라 줄여 준다: 9800 → 4600 → 0
    const r2 = run(['a41', 'a42', 'a43', 'a11', 'a12', 'a13', 'a41']);
    expect(pick(r2, 'main').at(-1)!.cooldownWait).toBeUndefined();
  });

  it('상대 캐릭터가 쓴 스킬도 래피드 타임으로 쿨타임을 줄이고, 쿨타임이 안 돈 스킬로는 태그가 밀린다', () => {
    // 윈드 커터 0 → 15000. 베타 어퍼 슬래시(태그 3120)로 9800. 다음 태그는 6240에 가능하지만 9800까지 밀림
    const r = run(['a41', 'b11', 'a41']);
    expect(r.cycles.map((p) => [p.start, p.tagOut])).toEqual([
      [0, 3120],
      [3120, 9800],
      [9800, 12920],
    ]);
    expect(pick(r, 'main', 3)[0].cooldownWait).toBe(3560);
  });

  it('휠브휠스는 터닝 드라이브를 두 번 써도 기다리지 않는다', () => {
    expect(pick(run(WHEEL), 'main').every((a) => a.cooldownWait === undefined)).toBe(true);
  });

  it('휠브휠브어의 두 번째 기가 크래시는 쿨타임 감소 없이는 기다린다', () => {
    const seq: SkillCode[] = ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'b41', 'b42', 'b43', 'b11', 'b12'];
    // 기가 420 → 15420. 터닝(1290) 10220, 휠(1650) 5020. 두 번째 기가는 1710 → 5020
    expect(pick(run(seq), 'main')[7].cooldownWait).toBe(5020 - 1710);
    // 고정 감소 5초면 기가 10초: 10420 → 5220 → 20, 기다리지 않는다
    expect(pick(run(seq, { cooldownReduction: 5 }), 'main').every((a) => a.cooldownWait === undefined)).toBe(true);
  });

  it('쿨타임 감소: % 먼저, 고정 감소는 10초까지 1초씩, 그 아래로는 1초당 5%, 5초 미만 불가', () => {
    const cd = (base: number, cooldownReduction: number, cooldownPercent = 0) =>
      reducedCooldown(base, { cooldownReduction, cooldownPercent });
    expect(cd(15000, 3)).toBe(12000);
    expect(cd(15000, 6)).toBe(9500);
    expect(cd(10000, 2)).toBe(9000);
    expect(cd(10000, 20)).toBe(5000);
    expect(cd(5000, 4)).toBe(5000);
    expect(cd(15000, 0, 6)).toBe(14100);
    // 인벤 2304/48082의 예: 12초, 6%, 모자 5초 → 8.14초
    expect(cd(12000, 5, 6)).toBe(8140);
  });

  it('쿨타임 감소 설정이 시뮬레이션에 반영된다', () => {
    // 윈드 커터 10초: 10000 → 문 스트라이크 4800 → 플래시 어썰터 0
    const r = run(['a41', 'a42', 'a43', 'a11', 'a21', 'a41'], { cooldownReduction: 5 });
    expect(pick(r, 'main').at(-1)!.cooldownWait).toBeUndefined();
  });
});

describe('타임라인', () => {
  it('본체 줄과 어시스트 줄에서 동작이 서로 겹치지 않는다', () => {
    const cases: SkillCode[][] = [
      [...MUN3, ...WHEEL],
      [...WHEEL, ...MUN3, 'a31'],
      ['a31', ...WHEEL, 'b11', 'b12', 'a31', 'a32'],
      [...MUN3, 'a31', 'b31', 'b32', 'b11'],
      [...WHEEL, 'sr', 'a11', 'a12', 'a13'],
      [...WHEEL, 'b11', 'sr', 'a11', 'a12', 'a13'],
      ['sr', 'a11', 'b11', 'sr'],
    ];
    for (const sequence of cases) {
      const r = run(sequence);
      for (const lane of [['main'], ['assist', 'wait']]) {
        const list = r.actions.filter((a) => lane.includes(a.role));
        for (let i = 1; i < list.length; i++) {
          expect(list[i].start).toBeGreaterThanOrEqual(list[i - 1].end);
        }
      }
    }
  });

  it('스로잉 웨폰 어시스트 피해량은 0.6배로 합산된다', () => {
    const r = run(['a22']);
    expect(pick(r, 'assist')[0].damage).toBeCloseTo(8870.4, 6);
  });

  it('빈 순서', () => {
    const r = run([]);
    expect([r.actions, r.cycles, r.duration, r.dps]).toEqual([[], [], 0, 0]);
  });
});

describe('초월자 륀느의 기원', () => {
  it('래피드 타임이 쓴 스킬까지 포함해 한 번 더 발동한다', () => {
    const on = { ...BASE, rhinne: true };
    const ready = new Map<SkillCode, number>();
    // 윈드 커터 15초: 쓰자마자 래피드 타임 한 번 더 → 9.8초
    applySkillUse(ready, 'a41', 0, on);
    expect(ready.get('a41')).toBe(9800);
    // 같은 체인의 윈드 스트라이크도 이제 윈드 커터를 줄인다 (원래 래피드 타임은 같은 체인 제외)
    applySkillUse(ready, 'a42', 240, on);
    expect(ready.get('a41')).toBe(4600);
    applySkillUse(ready, 'a43', 480, on);
    expect(ready.get('a41')).toBe(480);
  });

  it('윈윈스를 바로 이어 써도 기다리지 않고, 추가 타격 피해량은 넣지 않는다', () => {
    const seq: SkillCode[] = ['a41', 'a42', 'a43', 'a41', 'a42', 'a43'];
    const off = run(seq);
    const on = run(seq, { rhinne: true });
    expect(pick(off, 'main')[3].cooldownWait).toBeGreaterThan(0);
    expect(pick(on, 'main').every((a) => a.cooldownWait === undefined)).toBe(true);
    const mainDamage = (r: SimResult) => pick(r, 'main').reduce((sum, a) => sum + a.damage, 0);
    expect(mainDamage(on)).toBe(mainDamage(off));
  });

  it('쿨타임을 기다리지 않는 순서는 결과가 같다', () => {
    const seq = [...MUN3, ...WHEEL];
    const off = run(seq);
    const on = run(seq, { rhinne: true });
    expect([on.duration, on.totalDamage, on.actions.length]).toEqual([
      off.duration,
      off.totalDamage,
      off.actions.length,
    ]);
  });
});

describe('쉐도우 레인', () => {
  it('공용 스킬이라 그때의 본체가 쓰고, 태그를 일으키지 않는다', () => {
    expect(resolveCharacters(['sr', 'b11', 'sr', 'a11', 'sr'])).toEqual(['beta', 'beta', 'beta', 'alpha', 'alpha']);
    expect(resolveCharacters(['sr'])).toEqual(['alpha']);
    const r = run(['a11', 'sr', 'b11']);
    expect(r.cycles.map((p) => [p.main, p.skillCount])).toEqual([
      ['alpha', 2],
      ['beta', 1],
    ]);
  });

  it('어시스트를 부르지 않고, 후딜은 3,300ms다 (사용자 확인)', () => {
    // 문 스트라이크가 부른 어퍼 슬래시뿐
    expect(pick(run(['a11', 'sr', 'a11']), 'assist').map((a) => a.skill)).toEqual(['b11']);
    const r = run(['sr', 'a11']);
    expect(pick(r, 'main')[1].start).toBe(3300);
  });

  it('쉐레 캔슬: 시전 뒤 후딜 도중에 태그 가능 상태가 되면 그 순간 태그한다 (기원 중 윈윈스 ×4 → 쉐레)', () => {
    const r = run([...WWS, ...WWS, ...WWS, ...WWS, 'sr', 'b11'], { rhinne: true });
    // 쉐레는 3000에 나가고, 태그 쿨타임은 3120에 끝난다. 시뮬레이터에서는 마지막 스톰 브레이크(2730)의 어스 브레이크
    // 어시스트가 점핑 크래시 연계로 3000에 나가 3360까지 진행 중이라, 태그 가능 상태가 3360으로 밀린다.
    // (실측에서는 이 어스 브레이크가 나가지 않아 3120에 태그한다. 특수한 예외로 보고 넣지 않음: 사용자 결정)
    const blocker = r.actions.find((a) => a.id === r.lockouts[0].blockedBy)!;
    expect([blocker.skill, blocker.start, blocker.naturalEnd]).toEqual(['b43', 3000, 3360]);
    expect(r.lockouts).toEqual([
      {
        actionId: pick(r, 'main', 1).at(-1)!.id,
        cycle: 1,
        character: 'alpha',
        skill: 'sr',
        cast: 3000,
        delayEnd: 6300,
        tagAvailable: 3360,
        blockedBy: blocker.id,
        tagAt: 3360,
        outcome: 'canceled',
      },
    ]);
    expect(r.cycles[1].start).toBe(3360);
  });

  it('진행 중인 어시스트로 밀린 태그 가능 상태가 쉐레 시전 뒤면 캔슬된다 (사용자 확인: 윈문윈문 → 쉐레는 캔슬된다)', () => {
    // 윈문윈문 → 쉐레: 쉐레는 3300에 나간다. 태그 쿨타임(3120)에 파워 스텀프 어시스트(3000–3390)가 진행 중이라
    // 태그 가능 상태는 3390. 쉐레 시전 뒤이므로 3390에 태그해서 캔슬한다
    const sr = run([...WWS, 'a11', 'a12', 'a13', ...WWS, 'a11', 'a12', 'a13', 'sr', 'b31']);
    const power = sr.actions.find((a) => a.id === sr.lockouts[0].blockedBy)!;
    expect([power.skill, power.role, power.start, power.end]).toEqual(['b12', 'assist', 3000, 3390]);
    expect(sr.lockouts[0]).toMatchObject({ cast: 3300, tagAvailable: 3390, tagAt: 3390, outcome: 'canceled' });
    // 쉐레가 없어도 파워 스텀프가 끝나는 3390에 태그한다
    const plain = run([...WWS, 'a11', 'a12', 'a13', ...WWS, 'a11', 'a12', 'a13', 'b31']);
    expect(plain.cycles[1].start).toBe(3390);
  });

  it('구간 끝 뒤 차례인 어스 브레이크는 나가지 않고, 점핑 크래시로 쉐레가 캔슬된다 (사용자 확인: 기원 중 윈윈문윈 → 쉐레)', () => {
    // 마지막 스톰 브레이크(2880)의 어스 브레이크는 점핑 크래시 연계로 3150 차례라 구간 끝 3060에 사라진다.
    // (사용자 확인은 구간 끝 3,000ms 기준. 3,060ms로도 나가지 않는 것은 같다)
    // 태그 쿨타임(3120)에 점핑 크래시(2880–3210)가 진행 중이라 쉐레(3150) 캔슬의 태그 가능 상태는 3210
    const r = run([...WWS, ...WWS, 'a11', 'a12', 'a13', ...WWS, 'sr', 'b11'], { rhinne: true });
    expect(r.dropped[0]).toMatchObject({ cycle: 1, skill: 'b43', wouldStart: 3150, reason: 'expired', at: 3060 });
    expect(pick(r, 'assist', 1).some((a) => a.start > 3000)).toBe(false);
    const jump = r.actions.find((a) => a.id === r.lockouts[0].blockedBy)!;
    expect([jump.skill, jump.start, jump.end]).toEqual(['b42', 2880, 3210]);
    expect(r.lockouts[0]).toMatchObject({ cast: 3150, tagAvailable: 3210, tagAt: 3210, outcome: 'canceled' });
  });

  it('남은 후딜은 다음 태그 어시스트 줄의 대기로 이어진다', () => {
    // 윈문윈문 → 쉐레(3300, 후딜 6600까지) → 어퍼: 3390에 태그한다.
    // 베타가 스킬 하나만 쓰면 큐가 넘치지 않아 알파 어시스트가 나가지 못한다.
    // 남은 후딜 대기는 어시스트가 아니라 태그 가능 상태를 미루지 않고, 6510(3390 + 3120) 태그로 끊긴다
    const r = run([...WWS, 'a11', 'a12', 'a13', ...WWS, 'a11', 'a12', 'a13', 'sr', 'b11']);
    const wait = pick(r, 'wait', 2)[0];
    expect([wait.skill, wait.start, wait.end, wait.naturalEnd, wait.cutByTag]).toEqual(['sr', 3390, 6510, 6600, true]);
    expect(pick(r, 'assist', 2)).toEqual([]);
    // 큐가 넘치면 캔슬된다: 휠브휠스 → 쉐레(2640)는 태그 쿨타임 3120에 캔슬
    const wheel = run([...WHEEL, 'sr', 'a11', 'a12', 'a13']);
    expect(wheel.lockouts[0]).toMatchObject({ cast: 2640, tagAvailable: 3120, tagAt: 3120, outcome: 'canceled' });
    const w = pick(wheel, 'wait', 2)[0];
    expect([w.skill, w.start, w.end, w.canceled]).toEqual(['sr', 3120, 3450, true]);
  });

  it('시전할 때 이미 태그 가능 상태였으면 캔슬하지 못하고 후딜을 다 채운다', () => {
    // 휠브휠스 → 어퍼 슬래시: 태그 가능 3120, 쉐레는 3270
    const r = run([...WHEEL, 'b11', 'sr', 'a11']);
    expect(r.lockouts[0]).toMatchObject({
      cast: 3270,
      delayEnd: 6570,
      tagAvailable: 3120,
      tagAt: 6570,
      outcome: 'tooEarly',
    });
    expect(r.cycles[1].start).toBe(6570);
  });

  it('후딜이 먼저 끝나면 tooLate, 뒤에 같은 캐릭터 스킬이 이어지면 notLast', () => {
    // 두 번째 윈드 커터는 15000에 나가 그때 태그. 휠 윈드 → 쉐레 15060 (후딜 18360까지), 태그 가능 18120.
    // 다음 태그의 윈드 커터는 휠 윈드·쉐레의 래피드 타임을 받아도 19600에야 돌아서, 후딜이 먼저 끝난다
    const late = run(['a41', 'a41', 'b32', 'sr', 'a41']);
    expect(late.lockouts[0]).toMatchObject({
      cast: 15060,
      delayEnd: 18360,
      tagAvailable: 18120,
      tagAt: 19600,
      outcome: 'tooLate',
    });
    const notLast = run(['sr', 'a11', 'b11']);
    expect(notLast.lockouts[0]).toMatchObject({ cast: 0, delayEnd: 3300, outcome: 'notLast' });
    expect(notLast.lockouts[0].tagAt).toBeUndefined();
  });

  it('재사용 대기시간 300초는 래피드 타임으로 줄지 않는다', () => {
    for (const rhinne of [false, true]) {
      const o = { ...BASE, rhinne };
      const ready = new Map<SkillCode, number>();
      applySkillUse(ready, 'sr', 0, o);
      applySkillUse(ready, 'a11', 100, o);
      applySkillUse(ready, 'a41', 200, o);
      expect(ready.get('sr')).toBe(300000);
    }
  });
});

describe('어시스트 큐 구간', () => {
  const entries = (r: SimResult) => r.queue.map((q) => [q.skill, q.from, q.to, q.outcome]);

  it('발동했지만 앞 동작 때문에 바로 못 나간 어시스트는 나갈 때까지 큐에 있다', () => {
    const r = run(MUN3);
    // 첫 문 스트라이크의 어퍼 슬래시는 첫 어시스트 딜레이(60ms) 동안 큐에 있다
    expect(entries(r)[0]).toEqual(['b11', 0, 60, 'started']);
    // 마지막 쉐도우 스트라이크의 어퍼 슬래시는 파워 스텀프(2,400~2,790ms)가 끝날 때까지
    expect(entries(r).at(-1)).toEqual(['b11', 2430, 2790, 'started']);
    // 바로 나간 어시스트(피어스의 파워 스텀프 330ms 등)는 큐에 넣지 않는다
    expect(r.queue.some((q) => q.from === 330)).toBe(false);
  });

  it('큐가 넘치면 큐의 스킬은 그 시각에 나가고, 구간 끝이나 태그 전에 나가지 못하면 사라진다', () => {
    // 2태그: 터닝 드라이브의 롤링 커브는 남은 딜레이 대기 뒤 큐에 있다가, 휠 윈드가 들어와 큐가 넘치며 나간다
    const r = run([...LATE, 'b31', 'b32', 'b11']);
    expect(entries(r)).toContainEqual(['a31', 3300, 3660, 'started']);
    expect(entries(r)).toContainEqual(['a32', 3660, 3720, 'started']);
    // 윈문윈문 → 쉐레 → 어퍼: 3390에 태그. 어퍼 슬래시의 문 스트라이크는 쉐레 후딜(6600까지) 뒤 차례라
    // 구간 끝(3390 + 3060)에 사라진다
    const seq: SkillCode[] = [...WWS, 'a11', 'a12', 'a13', ...WWS, 'a11', 'a12', 'a13', 'sr', 'b11'];
    const sr = run(seq);
    expect(entries(sr).at(-1)).toEqual(['a11', 3390, 6450, 'expired']);
    expect(sr.dropped.at(-1)).toMatchObject({ cycle: 2, skill: 'a11', wouldStart: 6600, reason: 'expired', at: 6450 });
    // 구간 끝(3390 + 3300)이 태그(6510)보다 늦으면 태그로 사라진다
    const long = run(seq, { assistDuration: 3300 });
    expect(long.cycles[1].start).toBe(3390);
    expect(entries(long).at(-1)).toEqual(['a11', 3390, 6510, 'tag']);
  });

  it('구간 끝(3,000ms)에 나갈 차례인 큐의 어시스트는 나간다 (사용자 확인: 윈문윈문)', () => {
    // 윈윈스 / 문피쉐 / 윈윈스 / 문피: 피어스(2730)의 파워 스텀프는 어퍼 슬래시 연계로 3000에 나가고,
    // 태그는 파워 스텀프가 끝나는 3390에 한다
    // (기원 중 윈윈스 ×4의 마지막 어스 브레이크는 3000 차례인데도 실측에서 나가지 않지만 특수한 예외로 보고 넣지 않는다: 사용자 결정)
    // 구간 끝 시각을 포함하는지 보려고 어시스트 가능 시간을 3,000ms로 둔다. 기본값(3,060ms)에서도 결과는 같다
    for (const assistDuration of [3000, DEFAULT_OPTIONS.assistDuration]) {
      const r = run([...WWS, 'a11', 'a12', 'a13', ...WWS, 'a11', 'a12', 'b31'], { assistDuration });
      expect(entries(r)).toContainEqual(['b12', 2730, 3000, 'started']);
      const power = pick(r, 'assist', 1).at(-1)!;
      expect([power.skill, power.start, power.end, power.naturalEnd, power.cutByTag]).toEqual([
        'b12',
        3000,
        3390,
        3390,
        false,
      ]);
      expect(r.cycles[1].start).toBe(3390);
      expect(r.dropped).toEqual([]);
    }
  });

  it('구간 끝 뒤 차례인 큐의 어시스트는 본체가 스킬 도중이어도 나가지 않는다 (사용자 확인: 끝에 롤커를 쓰는지만 다른 두 순서)', () => {
    // 플래시 스핀 / 문피쉐 / 윈윈스 / 문피쉐: 마지막 쉐도우(2820)의 어퍼 슬래시는 파워 스텀프(2790~3180)가 끝나는 3180 차례.
    // 쉐도우에서 멈춰 본체가 쉬어도(~3090), 롤커(3090~3780)를 이어 써도 나가지 않는다
    const X0: SkillCode[] = ['a21', 'a22', 'a11', 'a12', 'a13', ...WWS, 'a11', 'a12', 'a13'];
    for (const seq of [X0, [...X0, 'a31']] as SkillCode[][]) {
      const r = run(seq);
      expect(spans(pick(r, 'assist', 1)).at(-1)).toEqual(['b12', 2790, 3180]);
      expect(r.dropped).toMatchObject([{ skill: 'b11', wouldStart: 3180, reason: 'expired', at: 3060 }]);
    }
  });

  it('큐 구간은 겹치지 않고, 나간 어시스트는 큐에서 나간 시각에 시작한다', () => {
    for (const sequence of [
      [...MUN3, ...WHEEL],
      [...WHEEL, ...MUN3, ...WHEEL],
      ['a41', 'a42', 'a43', 'a41', 'a42', 'a43', 'sr', 'b11'] as SkillCode[],
    ]) {
      for (const rhinne of [false, true]) {
        const r = run(sequence, { rhinne });
        const byId = new Map(r.actions.map((a) => [a.id, a]));
        for (const [i, q] of r.queue.entries()) {
          expect(q.to).toBeGreaterThan(q.from);
          if (i > 0) expect(q.from).toBeGreaterThanOrEqual(r.queue[i - 1].to);
          expect(byId.get(q.triggeredBy)!.start).toBe(q.from);
          if (q.outcome === 'started') expect(byId.get(q.actionId!)!.start).toBe(q.to);
        }
        expect(r.queue.filter((q) => q.outcome !== 'started')).toHaveLength(r.dropped.length);
      }
    }
  });
});

describe('고급 설정: 스킬 값', () => {
  const W4: SkillCode[] = [...WWS, ...WWS, ...WWS, ...WWS, 'b11'];

  it('바꾼 본체·어시스트 딜레이와 피해량을 쓴다', () => {
    const r = run(['a11', 'a12', 'a13', 'b11'], {
      skillOverrides: { a12: { delay: { link: 330 } }, a13: { delay: { normal: 210 } }, a11: { damage: 1 } },
    });
    expect(spans(pick(r, 'main', 1))).toEqual([
      ['a11', 0, 330],
      ['a12', 330, 660],
      ['a13', 660, 870],
    ]);
    expect(pick(r, 'main', 1)[0].damage).toBe(1);
  });

  it('WZ 예측값이면 기원 중 윈윈스 ×4의 마지막 어스 브레이크가 3,030ms 차례라 나가지 않는다 (구간 3,000ms)', () => {
    const skillOverrides = {
      a13: { delay: { normal: 210 } },
      b42: { assistDelay: { normal: 300, link: 300 } },
      b43: { assistDelay: { normal: 390 } },
    };
    const r = run(W4, { rhinne: true, assistDuration: 3000, skillOverrides });
    expect(pick(r, 'assist', 1).at(-1)!.skill).toBe('b42');
    expect(r.cycles[0].tagOut).toBe(3120);
    expect(run(W4, { rhinne: true, assistDuration: 3000 }).cycles[0].tagOut).toBe(3360);
  });

  it('롤링 커브 (벽)은 연계 딜레이만 따로 두고 일반 딜레이는 롤링 커브의 값을 쓴다', () => {
    const r = run(['a31w', 'a32', 'a31w'], {
      cooldownPercent: 100,
      skillOverrides: { a31: { delay: { normal: 720 } }, a31w: { delay: { link: 570 } } },
    });
    expect(spans(pick(r, 'main'))).toEqual([
      ['a31w', 0, 570],
      ['a32', 570, 1140],
      ['a31w', 1140, 1860],
    ]);
  });
});

describe('추가 공격', () => {
  it('쉐도우 플래시 검격마다 래피드 타임으로 모든 스킬의 쿨타임을 줄인다 (같은 체인도)', () => {
    const r = run(['a41', 'a42', 'a43', 'a41'], { shadowFlash: 'sfAlpha' });
    expect(r.extraAttacks.map((e) => [e.source, e.at, e.hit])).toEqual([
      ['sfAlpha', 510, 1],
      ['sfAlpha', 600, 2],
      ['sfAlpha', 690, 3],
    ]);
    // 윈드 커터 15초 쿨타임: 검격 3회로 690ms에 돈다
    expect(r.extraAttacks[0].cooldowns).toEqual([{ skill: 'a41', before: 14490, after: 9290 }]);
    expect(pick(r, 'main')[3].start).toBe(750);
    expect(pick(r, 'main')[3].cooldownWait).toBeUndefined();
    expect(run(['a41', 'a42', 'a43', 'a41']).actions.find((a) => a.seqIndex === 3)!.start).toBe(15000);
  });

  it('쿨타임을 기다리는 동안의 검격도 반영해 더 일찍 쓴다', () => {
    const r = run(['a41', 'a41'], { shadowFlash: 'sfBeta' });
    const second = pick(r, 'main')[1];
    expect(second.start).toBe(810);
    expect(second.cooldownWait).toBe(300);
  });

  it('검격 피해량은 합계에 넣지 않고, 순서가 끝난 뒤의 검격도 기록한다', () => {
    const r = run(['a11'], { shadowFlash: 'sfBeta' });
    expect(r.totalDamage).toBe(run(['a11']).totalDamage);
    expect(r.extraAttacks.map((e) => e.at)).toEqual([510, 660, 810]);
    expect(r.extraAttacks[0].damage).toBeCloseTo(1670 * 12 * 1.6);
  });

  it('기원 추가 타격은 본체 스킬마다 같은 시각에 기록한다', () => {
    const r = run(['a41', 'a42'], { rhinne: true });
    const mains = pick(r, 'main');
    expect(r.extraAttacks.map((e) => [e.source, e.at, e.triggeredBy])).toEqual([
      ['rhinne', 0, mains[0].id],
      ['rhinne', 240, mains[1].id],
    ]);
    // 기원 래피드 타임은 방금 쓴 스킬도 줄인다
    expect(r.extraAttacks[0].cooldowns).toEqual([{ skill: 'a41', before: 15000, after: 9800 }]);
    expect(r.extraAttacks[1].cooldowns).toEqual([{ skill: 'a41', before: 9560, after: 4360 }]);
  });
});

describe('시전 뒤 태그까지의 최소 시간', () => {
  const WMW: SkillCode[] = [...WWS, 'a11', 'a12', 'a13', ...WWS, 'a31', 'a32', 'b31'];

  it('이미 태그 가능해도 롤링 어썰터는 90ms가 지나야 태그하고, 남은 딜레이는 어시스트 줄로 이어진다', () => {
    const r = run(['sfAlpha', ...WMW]);
    expect(r.cycles[0].tagAvailable).toBeLessThan(3600);
    expect(spans(pick(r, 'main')).slice(-2)).toEqual([
      ['a32', 3600, 3690],
      ['b31', 3690, 4170],
    ]);
    expect(spans(pick(r, 'wait', 2))).toEqual([['a32', 3690, 4170]]);
  });

  it('태그 가능 상태가 더 늦으면 그때 태그한다', () => {
    const r = run(WMW);
    expect(spans(pick(r, 'main')).slice(-2)).toEqual([
      ['a32', 3090, 3240],
      ['b31', 3240, 3720],
    ]);
  });
});

describe('순서에 넣은 쉐도우 플래시', () => {
  it('설치 → 폭파, 폭파 → 다음 스킬, 설치 → 다른 스킬 딜레이는 알파·베타 모두 510', () => {
    const starts = (sequence: SkillCode[]) => pick(run(sequence), 'main').map((a) => a.start);
    expect(starts(['sfAlpha', 'sfAlpha2', 'a11'])).toEqual([0, 510, 1020]);
    expect(starts(['sfBeta', 'sfBeta2', 'b11'])).toEqual([0, 510, 1020]);
    expect(starts(['sfAlpha', 'a11', 'sfAlpha2'])).toEqual([0, 510, 900]);
    expect(starts(['sfBeta', 'b11', 'sfBeta2'])).toEqual([0, 510, 1140]);
  });

  it('설치는 래피드 타임을 일으키고, 폭파는 동작이 아니라 검격 3회가 일으킨다', () => {
    const r = run(['a41', 'sfAlpha', 'sfAlpha2']);
    const boom = pick(r, 'main')[2];
    expect(boom.start).toBe(1020);
    expect(r.extraAttacks.map((e) => [e.source, e.at, e.hit, e.triggeredBy])).toEqual([
      ['sfAlpha', 1530, 1, boom.id],
      ['sfAlpha', 1620, 2, boom.id],
      ['sfAlpha', 1710, 3, boom.id],
    ]);
    // 윈드 커터 15초 - 설치 5.2초 = 9.8초에서 1,530ms가 지남. 쉐도우 플래시 자신의 쿨타임은 줄지 않는다
    expect(r.extraAttacks[0].cooldowns).toEqual([{ skill: 'a41', before: 8270, after: 3070 }]);
  });

  it('폭파한 뒤 태그하면 남은 후딜이 끊기고, 검격은 그대로 나간다 (사용자 실측: 태그는 510보다 일찍 됨)', () => {
    // 문피쉐 ×4 뒤라 폭파할 때는 이미 태그 가능
    const r = run([...MUN3, 'a11', 'a12', 'a13', 'sfAlpha', 'sfAlpha2', 'b11']);
    const boom = pick(r, 'main').find((a) => a.skill === 'sfAlpha2')!;
    const beta = pick(r, 'main').at(-1)!;
    expect(boom.start).toBeGreaterThan(r.cycles[0].tagAvailable);
    expect(beta.start).toBe(boom.start);
    expect(boom.naturalEnd - boom.start).toBe(510);
    expect(r.extraAttacks.map((e) => e.at - boom.start)).toEqual([510, 600, 690]);
  });

  it('기원 추가 타격은 설치만 일으킨다', () => {
    const r = run(['sfAlpha', 'sfAlpha2'], { rhinne: true });
    expect(r.extraAttacks.filter((e) => e.source === 'rhinne').map((e) => e.at)).toEqual([0]);
  });

  it('다시 설치할 때는 쿨타임 40초를 기다린다', () => {
    const r = run(['sfAlpha', 'sfAlpha2', 'sfAlpha']);
    expect(pick(r, 'main')[2].start).toBe(40000);
  });

  it('어시스트를 부르지 않고, 피해량은 합계에 넣는다', () => {
    const r = run(['sfBeta', 'sfBeta2']);
    expect(pick(r, 'assist')).toEqual([]);
    expect(r.totalDamage).toBeCloseTo(1860 * 5 * 1.6 + 1670 * 12 * 3 * 1.6);
    expect(r.extraAttacks[0].damage).toBeCloseTo(1670 * 12 * 1.6);
  });
});

describe('에고 웨폰', () => {
  const egoAt = (r: SimResult) =>
    r.extraAttacks.filter((e) => e.character !== undefined).map((e) => [e.character, e.at]);

  it('고른 본체 스킬의 시전 시각부터 알파 에고 웨폰이 690ms부터 120ms 간격으로 9회 공격한다', () => {
    const r = run(['a11', 'a12', 'a13'], {
      egoWeapon: true,
      egoTriggers: [{ role: 'main', seqIndex: 1 }],
    });
    const pierce = pick(r, 'main')[1];
    expect(egoAt(r)).toEqual(Array.from({ length: 9 }, (_, i) => ['alpha', pierce.start + 690 + 120 * i]));
    expect(r.extraAttacks.every((e) => e.triggeredBy === pierce.id)).toBe(true);
    expect(r.egoTriggers).toEqual([
      { role: 'main', seqIndex: 1, status: 'fired', actionId: pierce.id, character: 'alpha', at: pierce.start },
    ]);
  });

  it('끄면 고른 스킬이 있어도 발동하지 않는다', () => {
    const r = run(['a11'], { egoWeapon: false, egoTriggers: [{ role: 'main', seqIndex: 0 }] });
    expect(r.extraAttacks).toEqual([]);
    expect(r.egoTriggers).toEqual([]);
  });

  it('어시스트로도 발동하고, 그 캐릭터(베타)의 에고 웨폰이 정해진 시각에 공격한다', () => {
    const r = run([...WWS, 'b11'], {
      egoWeapon: true,
      egoTriggers: [{ role: 'assist', seqIndex: 0 }],
    });
    const giga = pick(r, 'assist', 1)[0];
    expect(giga.skill).toBe('b41');
    expect(egoAt(r)).toEqual([1260, 1440, 1800, 1980, 2580, 2760].map((d) => ['beta', giga.start + d]));
  });

  it('어떤 에고 웨폰이 나가는지는 고른 스킬의 캐릭터로 정한다', () => {
    const r = run(['b41', 'b42', 'b43', 'a41'], {
      egoWeapon: true,
      egoTriggers: [
        { role: 'main', seqIndex: 0 },
        { role: 'main', seqIndex: 3 },
      ],
    });
    expect(r.egoTriggers.map((t) => [t.seqIndex, t.character, t.status])).toEqual([
      [0, 'beta', 'fired'],
      [3, 'alpha', 'fired'],
    ]);
    expect(r.extraAttacks.filter((e) => e.source === 'egoBeta')).toHaveLength(6);
    expect(r.extraAttacks.filter((e) => e.source === 'egoAlpha')).toHaveLength(9);
  });

  it('같은 캐릭터는 재발동 대기시간 14초 안에 다시 발동하지 않는다 (다른 캐릭터는 따로)', () => {
    const r = run([...WWS, 'a11', 'b11'], {
      egoWeapon: true,
      egoTriggers: [
        { role: 'main', seqIndex: 0 },
        { role: 'main', seqIndex: 3 },
        { role: 'main', seqIndex: 4 },
      ],
    });
    expect(r.egoTriggers.map((t) => t.status)).toEqual(['fired', 'cooldown', 'fired']);
  });

  it('공격마다 래피드 타임으로 쿨타임을 줄여, 그 뒤 스킬을 더 일찍 쓴다', () => {
    const r = run([...WWS, 'a41'], {
      egoWeapon: true,
      egoTriggers: [{ role: 'main', seqIndex: 0 }],
    });
    // 690·810·930ms 공격으로 윈드 커터 쿨타임이 930ms에 돈다
    expect(pick(r, 'main')[3].start).toBe(930);
    // 에고 웨폰 피해량은 합계에 넣지 않는다
    expect(r.totalDamage).toBe(r.actions.reduce((sum, a) => sum + a.damage, 0));
  });
});
