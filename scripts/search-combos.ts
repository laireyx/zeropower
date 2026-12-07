/*
 * 콤보 탐색: 기준 콤보(문피쉐 ×3 + 휠브휠스)보다 초당 피해량이 높은 반복 사이클이 있는지 찾는다.
 * 실행: pnpm search [--max-last-start=3000] [--max-wait=0] [--cut=full|linear] [--cd=0] [--cd-percent=0] [--wall]
 *
 * --max-last-start: 1태그에서 마지막 스킬을 쓸 수 있는 가장 늦은 시각 (ms).
 *   태그 쿨타임(3120) 이하면 모든 스킬을 태그 쿨타임 안에 쓴다. 더 크게 주면 넘겨서 본체만 더 치는 경우도 본다.
 * --max-wait: 1태그에서 쿨타임이 돌 때까지 기다려도 되는 시간 합 (ms). 기본 0은 기다리지 않는 순서만.
 * --cut: 캔슬되거나 태그로 끊긴 어시스트의 피해량. full은 전부(시뮬레이터 기본), linear는 진행된 비율만큼.
 * --cd, --cd-percent: 재사용 대기시간 고정 감소(초)와 % 감소.
 * --wall: 롤링 커브 대신 롤링 커브 (벽)을 쓴다 (롤링 어썰터로 연계할 때 600ms).
 * --rhinne: 초월자 륀느의 기원 버프 중 (본체 스킬마다 추가 타격, 추가 타격도 래피드 타임 발동).
 */
import { DEFAULT_OPTIONS } from '../src/sim/engine.ts';
import {
  rotationDps,
  enumerateCycles,
  cycleLabel,
  searchRotations,
  steadyRotation,
  type Rotation,
  type CutDamage,
  type CycleCandidate,
} from '../src/sim/search.ts';
import type { SkillCode } from '../src/sim/types.ts';

const argOf = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const maxLastStart = Number(argOf('max-last-start') ?? 3000);
const maxWait = Number(argOf('max-wait') ?? 0);
const cut = (argOf('cut') ?? 'full') as CutDamage;
const o = {
  ...DEFAULT_OPTIONS,
  cooldownReduction: Number(argOf('cd') ?? 0),
  cooldownPercent: Number(argOf('cd-percent') ?? 0),
  rhinne: process.argv.includes('--rhinne'),
};
const wall = process.argv.includes('--wall');

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const pct = (x: number, base: number) => `${x >= base ? '+' : ''}${(((x - base) / base) * 100).toFixed(2)}%`;

/** 비교 기준: 문피쉐 ×3 + 휠브휠스 (docs/references.md의 탐색 결과도 이 기준) */
const known = {
  alpha: { name: '문피쉐 ×3', skills: ['a11', 'a12', 'a13', 'a11', 'a12', 'a13', 'a11', 'a12', 'a13'] as SkillCode[] },
  beta: { name: '휠브휠스', skills: ['b31', 'b32', 'b41', 'b42', 'b43', 'b31', 'b32', 'b21', 'b22'] as SkillCode[] },
};
const base = rotationDps([known.alpha.skills, known.beta.skills], o, cut);

console.log(
  `# 콤보 탐색 (마지막 스킬 시전 ≤ ${maxLastStart}ms, 쿨타임 대기 ≤ ${maxWait}ms, 끊긴 어시스트 피해량 ${cut}, ` +
    `쿨타임 감소 ${o.cooldownReduction}초·${o.cooldownPercent}%${wall ? ', 롤링 커브 (벽)' : ''}${o.rhinne ? ', 초월자 륀느의 기원' : ''})\n`,
);
console.log(
  `기준: ${known.alpha.name} + ${known.beta.name} 반복 = ${fmt(base.dps)} %/s ` +
    `(사이클 ${fmt(base.duration)}ms, ${fmt(base.damage)}%)\n`,
);

const t0 = performance.now();
const result = searchRotations(maxLastStart, o, cut, 10, maxWait, wall);
console.log(
  `1태그 후보: 알파 ${fmt(result.alphaCount)}개, 베타 ${fmt(result.betaCount)}개, ` +
    `꼬리 노드 ${result.nodeCount}개, ${((performance.now() - t0) / 1000).toFixed(1)}초\n`,
);

const printRotation = (title: string, c: Rotation) => {
  const check = rotationDps(
    c.steps.map((s) => s.cycle.skills),
    o,
    cut,
  );
  console.log(`## ${title}: ${fmt(c.dps)} %/s (${pct(c.dps, base.dps)})`);
  console.log(`전체 시뮬레이션 확인: ${fmt(check.dps)} %/s, 사이클 ${fmt(check.duration)}ms\n`);
  for (const s of c.steps) {
    console.log(
      `- ${s.cycle.character === 'alpha' ? '알파' : '베타'} ${fmt(s.duration)}ms ` +
        `(마지막 시전 ${fmt(s.lastStart)}${s.wait ? `, 쿨타임 대기 ${fmt(s.wait)}` : ''}): ` +
        `${cycleLabel(s.cycle.skills)} — ${fmt(s.damage)}%`,
    );
    console.log(`  \`${s.cycle.skills.join(' ')}\``);
  }
  console.log();
};

printRotation('최고 사이클', result.best);

console.log('## 알파 1태그 + 베타 1태그 반복 상위 10\n');
console.log('| # | %/s | 대비 | 알파 | 베타 |');
console.log('|---|---|---|---|---|');
result.topPairs.forEach((c, i) => {
  const [a, b] = c.steps;
  console.log(
    `| ${i + 1} | ${fmt(c.dps)} | ${pct(c.dps, base.dps)} | ${cycleLabel(a.cycle.skills)} | ${cycleLabel(b.cycle.skills)} |`,
  );
});
console.log();

/** 한쪽 1태그를 고정했을 때 다른 쪽 최고 */
const bestPartner = (fixed: SkillCode[], fixedFirst: boolean, partners: CycleCandidate[]) => {
  let best: { dps: number; p: CycleCandidate } | null = null;
  for (const p of partners) {
    const { dps } = steadyRotation(fixedFirst ? [fixed, p.skills] : [p.skills, fixed], o, cut);
    if (!best || dps > best.dps) best = { dps, p };
  }
  const rotation: SkillCode[][] = fixedFirst ? [fixed, best!.p.skills] : [best!.p.skills, fixed];
  return { ...best!, check: rotationDps(rotation, o, cut) };
};
const alphaAll = enumerateCycles('alpha', maxLastStart, o, maxWait, wall);
const betaAll = enumerateCycles('beta', maxLastStart, o, maxWait, wall);
const withKnownBeta = bestPartner(known.beta.skills, false, alphaAll);
const withKnownAlpha = bestPartner(known.alpha.skills, true, betaAll);
console.log('## 한쪽만 바꾸기\n');
console.log(
  `- 베타 ${known.beta.name} 고정, 최고 알파: ${cycleLabel(withKnownBeta.p.skills)} → ` +
    `${fmt(withKnownBeta.check.dps)} %/s (${pct(withKnownBeta.check.dps, base.dps)})`,
);
console.log(`  \`${withKnownBeta.p.skills.join(' ')}\``);
console.log(
  `- 알파 ${known.alpha.name} 고정, 최고 베타: ${cycleLabel(withKnownAlpha.p.skills)} → ` +
    `${fmt(withKnownAlpha.check.dps)} %/s (${pct(withKnownAlpha.check.dps, base.dps)})`,
);
console.log(`  \`${withKnownAlpha.p.skills.join(' ')}\``);
