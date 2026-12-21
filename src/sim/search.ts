/*
 * 콤보 탐색
 *
 * 1태그(한 캐릭터가 본체인 구간)의 스킬 순서를 모두 만들어 보고, 1태그를 번갈아 반복하는
 * 사이클 중 초당 피해량이 가장 높은 것을 찾는다. 평가는 전부 simulate()로 한다.
 *
 * 가정:
 * - 연계 스킬은 바로 앞이 체인의 앞 스킬일 때만 쓸 수 있다 (피어스 쓰러스트는 문 스트라이크 바로 뒤).
 *   그래서 1태그는 체인 앞부분(문, 문→피어스, 문→피어스→쉐도우 …)을 이어 붙인 것이다.
 * - 체인을 끝까지 쓰지 않았으면 바로 같은 체인을 다시 시작할 수 없다 (같은 키를 누르면 다음 연계가 나간다).
 * - 쿨타임이 돌지 않은 스킬은 기본으로 쓰지 않는다. maxWait을 주면 1태그에서 그 시간까지는 쿨타임을 기다린다.
 * - 1태그를 시작할 때 그 캐릭터의 스킬은 모두 쿨타임이 돌아 있다. 상대 태그에서 스킬을 세 번만 써도
 *   래피드 타임으로 가장 긴 쿨타임(15초)이 다 돌기 때문. 찾은 사이클은 전체 시뮬레이션으로 다시 확인한다.
 * - 공용 스킬(쉐도우 레인)은 반복 사이클에 넣지 않는다 (재사용 대기시간 300초).
 *
 * 앞 태그가 다음 태그에 주는 영향은 "태그 시점에 남은 마지막 스킬의 딜레이"(꼬리)뿐이다
 * (첫 어시스트를 막는 대기). 1태그의 길이와 다음 태그로 넘기는 꼬리는 본체 스킬만으로 정해지지만, 피해량은
 * 들어오는 꼬리에 따라 달라질 수 있다: 첫 어시스트가 밀리면 태그 전에 나가는 어시스트와 태그로 끊기는 어시스트가 바뀐다.
 * 그래서 (다음에 쓸 캐릭터, 들어오는 꼬리)를 노드로 두면 사이클 탐색이 작은 그래프 문제가 된다.
 * 노드는 앞 태그 없이 시작한 꼬리(첫 어시스트 딜레이)에서 닿을 수 있는 것만 만든다.
 */
import {
  applySkillUse,
  DEFAULT_OPTIONS,
  mainDelay,
  otherCharacter,
  readyTime,
  resolveCharacters,
  simulate,
} from './engine.ts';
import { isPlant, SKILLS } from './skills.ts';
import type { Character, SimOptions, SkillCode, TimelineAction } from './types.ts';

/**
 * 캔슬되거나 태그로 끊긴 어시스트의 피해량을 어떻게 셀지.
 * full: 전부 (시뮬레이터 기본), linear: 원래 딜레이 중 실제로 진행된 비율만큼
 */
export type CutDamage = 'full' | 'linear';

export function actionDamage(a: TimelineAction, cut: CutDamage): number {
  if (cut === 'full' || a.role !== 'assist' || !(a.canceled || a.cutByTag)) return a.damage;
  return a.damage * ((a.end - a.start) / (a.naturalEnd - a.start));
}

/** 체인의 앞부분 하나. 1태그는 이것들을 이어 붙여 만든다 */
export interface ChainUnit {
  /** 체인 첫 스킬 */
  chain: SkillCode;
  skills: SkillCode[];
  /** 체인 끝까지 썼는지 */
  complete: boolean;
}

export interface CycleCandidate {
  character: Character;
  skills: SkillCode[];
  /** 마지막 스킬 시전 시각 (1태그 시작 기준) */
  lastStart: number;
  /** 쿨타임을 기다린 시간 합 (ms) */
  wait: number;
}

/** 체인 첫 스킬. 쉐도우 플래시는 탐색에 넣지 않는다. wall이면 롤링 커브 대신 롤링 커브 (벽)을 쓴다 (다른 딜레이 버전은 둘 중 하나만) */
const chainStarters = (character: Character, wall: boolean): SkillCode[] => {
  const all = Object.values(SKILLS);
  const followers = new Set(all.map((s) => s.chainNext).filter(Boolean));
  return all
    .filter((s) => s.character === character && !followers.has(s.code) && !s.variantOf && !isPlant(s.code))
    .map((s) => (wall ? all.find((v) => v.variantOf === s.code)?.code : undefined) ?? s.code);
};

export function chainUnits(character: Character, wall = false): ChainUnit[] {
  const units: ChainUnit[] = [];
  for (const chain of chainStarters(character, wall)) {
    const skills: SkillCode[] = [];
    for (let code: SkillCode | undefined = chain; code; code = SKILLS[code].chainNext) {
      skills.push(code);
      units.push({ chain, skills: [...skills], complete: SKILLS[code].chainNext === undefined });
    }
  }
  return units;
}

/**
 * 마지막 스킬 시전 시각이 maxLastStart 이하이고, 쿨타임을 기다린 시간 합이 maxWait 이하인 1태그를 모두 만든다.
 * wall이면 롤링 커브 대신 롤링 커브 (벽)을 쓴다
 */
export function enumerateCycles(
  character: Character,
  maxLastStart: number,
  o: SimOptions = DEFAULT_OPTIONS,
  maxWait = 0,
  wall = false,
): CycleCandidate[] {
  const units = chainUnits(character, wall);
  const out: CycleCandidate[] = [];
  const rec = (
    skills: SkillCode[],
    nextStart: number,
    prev: ChainUnit | null,
    readyAt: Map<SkillCode, number>,
    waited: number,
  ) => {
    units: for (const u of units) {
      if (prev && prev.chain === u.chain && !prev.complete) continue;
      const ready = new Map(readyAt);
      let t = nextStart;
      let lastStart = t;
      let wait = waited;
      for (let i = 0; i < u.skills.length; i++) {
        const code = u.skills[i];
        const readyAt = readyTime(ready, code);
        if (readyAt > t) {
          wait += readyAt - t;
          if (wait > maxWait) continue units;
          t = readyAt;
        }
        lastStart = t;
        applySkillUse(ready, code, t, o);
        t += mainDelay(code, u.skills[i + 1], o);
      }
      if (lastStart > maxLastStart) continue;
      const next = [...skills, ...u.skills];
      out.push({ character, skills: next, lastStart, wait });
      rec(next, t, u, ready, wait);
    }
  };
  rec([], 0, null, new Map(), 0);
  return out;
}

/** 들어오는 꼬리를 받은 1태그의 결과 */
export interface CycleOutcome {
  /** 이 태그 동안 들어가는 피해량 (본체 + 어시스트) */
  damage: number;
  /** 1태그 길이: 태그 시각 - 1태그 시작 */
  duration: number;
  /** 다음 태그 첫 어시스트가 나갈 수 있는 시각 (다음 태그 시작 기준) */
  tail: number;
  /** 마지막 스킬 시전 시각 (1태그 시작 기준) */
  lastStart: number;
  /** 쿨타임을 기다린 시간 합 (ms) */
  wait: number;
}

/**
 * 한 캐릭터의 1태그 하나를, 앞 태그가 꼬리 tailIn을 남겼다고 보고 시뮬레이션한다.
 * 앞 태그까지 시뮬레이션했을 때의 두 번째 태그와 같다 (쿨타임은 모두 돌아 있다고 본다).
 */
export function evalCycle(
  skills: SkillCode[],
  tailIn: number,
  o: SimOptions = DEFAULT_OPTIONS,
  cut: CutDamage = 'full',
): CycleOutcome {
  const r = simulate({ sequence: skills, options: o, carryOver: tailIn });
  const [p] = r.cycles;
  const mains = r.actions.filter((a) => a.role === 'main');
  const last = mains.at(-1)!;
  return {
    damage: r.actions.reduce((acc, a) => acc + actionDamage(a, cut), 0),
    duration: p.tagOut - p.start,
    tail: Math.max(o.firstAssistDelay, last.naturalEnd - p.tagOut),
    lastStart: p.lastCast - p.start,
    wait: mains.reduce((acc, a) => acc + (a.cooldownWait ?? 0), 0),
  };
}

/** 반복 사이클의 정상 상태 초당 피해량: n+1번 반복과 n번 반복의 차이로 계산 */
export function rotationDps(rotation: SkillCode[][], o: SimOptions = DEFAULT_OPTIONS, cut: CutDamage = 'full', n = 2) {
  const run = (k: number) => {
    const r = simulate({ sequence: Array.from({ length: k }, () => rotation.flat()).flat(), options: o });
    return { duration: r.duration, damage: r.actions.reduce((acc, a) => acc + actionDamage(a, cut), 0) };
  };
  const a = run(n);
  const b = run(n + 1);
  const damage = b.damage - a.damage;
  const duration = b.duration - a.duration;
  return { damage, duration, dps: (damage / duration) * 1000 };
}

/** 사이클을 이루는 1태그 하나와, 앞 태그의 꼬리를 받았을 때의 결과 */
export interface RotationStep extends CycleOutcome {
  cycle: CycleCandidate;
  /** 들어오는 꼬리 */
  tailIn: number;
}

export interface Rotation {
  steps: RotationStep[];
  damage: number;
  duration: number;
  dps: number;
}

const makeRotation = (steps: RotationStep[]): Rotation => {
  const damage = steps.reduce((s, x) => s + x.damage, 0);
  const duration = steps.reduce((s, x) => s + x.duration, 0);
  return { steps, damage, duration, dps: (damage / duration) * 1000 };
};

/**
 * 1태그 순서 rotation을 반복할 때의 정상 상태. 꼬리가 앞에서 나온 값으로 돌아올 때까지 돌리고,
 * 그 사이의 1태그들을 한 사이클로 본다 (보통 한 바퀴).
 */
export function steadyRotation(
  rotation: SkillCode[][],
  o: SimOptions = DEFAULT_OPTIONS,
  cut: CutDamage = 'full',
): Rotation {
  const rounds: { tail: number; steps: RotationStep[] }[] = [];
  let tail = o.firstAssistDelay;
  for (;;) {
    const seen = rounds.findIndex((r) => r.tail === tail);
    if (seen >= 0) return makeRotation(rounds.slice(seen).flatMap((r) => r.steps));
    const roundTail = tail;
    const steps = rotation.map((skills) => {
      const out = evalCycle(skills, tail, o, cut);
      const step: RotationStep = {
        ...out,
        cycle: { character: resolveCharacters(skills)[0], skills, lastStart: out.lastStart, wait: out.wait },
        tailIn: tail,
      };
      tail = out.tail;
      return step;
    });
    rounds.push({ tail: roundTail, steps });
  }
}

interface Edge {
  from: number;
  to: number;
  /** 같은 (출발, 도착) 사이에서 길이마다 피해량이 가장 큰 1태그 */
  steps: RotationStep[];
}

/** 비율(피해량/길이)이 가장 큰 사이클. λ 이분 탐색 + Bellman-Ford 양수 사이클 찾기 */
function maxRatioLoop(nodeCount: number, edges: Edge[]): Edge[] {
  const weightOf = (e: Edge, lambda: number) => {
    let best = -Infinity;
    let pick = e.steps[0];
    for (const s of e.steps) {
      const w = s.damage - lambda * s.duration;
      if (w > best) [best, pick] = [w, s];
    }
    return { w: best, pick };
  };
  const findLoop = (lambda: number): Edge[] | null => {
    const dist = new Array<number>(nodeCount).fill(0);
    const pred = new Array<Edge | null>(nodeCount).fill(null);
    const weighted = edges.map((e) => ({ e, ...weightOf(e, lambda) }));
    let x = -1;
    for (let i = 0; i < nodeCount; i++) {
      x = -1;
      for (const { e, w, pick } of weighted) {
        if (dist[e.from] + w > dist[e.to] + 1e-9) {
          dist[e.to] = dist[e.from] + w;
          pred[e.to] = { ...e, steps: [pick] };
          x = e.to;
        }
      }
      if (x === -1) return null;
    }
    for (let i = 0; i < nodeCount; i++) x = pred[x]!.from;
    const loop: Edge[] = [];
    let v = x;
    do {
      const e = pred[v]!;
      loop.unshift(e);
      v = e.from;
    } while (v !== x);
    return loop;
  };
  let lo = 0;
  let hi = 1000;
  let best = findLoop(lo)!;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    const c = findLoop(mid);
    if (c) [lo, best] = [mid, c];
    else hi = mid;
  }
  return best;
}

export interface SearchResult {
  alphaCount: number;
  betaCount: number;
  /** (다음에 쓸 캐릭터, 들어오는 꼬리) 노드 수 */
  nodeCount: number;
  /** 모든 반복 사이클 중 최고 */
  best: Rotation;
  /** 알파 1태그 + 베타 1태그 반복 중 상위 */
  topPairs: Rotation[];
}

export function searchRotations(
  maxLastStart: number,
  o: SimOptions = DEFAULT_OPTIONS,
  cut: CutDamage = 'full',
  top = 10,
  maxWait = 0,
  wall = false,
): SearchResult {
  const candidates: Record<Character, CycleCandidate[]> = {
    alpha: enumerateCycles('alpha', maxLastStart, o, maxWait, wall),
    beta: enumerateCycles('beta', maxLastStart, o, maxWait, wall),
  };

  // 노드: (다음에 쓸 캐릭터, 들어오는 꼬리). 앞 태그 없이 시작한 꼬리에서 닿는 것을 차례로 만든다
  const nodes: { character: Character; tail: number }[] = [];
  const nodeIndex = new Map<string, number>();
  const node = (character: Character, tail: number) => {
    const key = `${character}:${tail}`;
    let i = nodeIndex.get(key);
    if (i === undefined) {
      i = nodes.length;
      nodes.push({ character, tail });
      nodeIndex.set(key, i);
    }
    return i;
  };
  node('alpha', o.firstAssistDelay);
  node('beta', o.firstAssistDelay);

  // 출발 노드 → 도착 노드 → 1태그 길이 → 피해량이 가장 큰 1태그
  const table = new Map<number, Map<number, Map<number, RotationStep>>>();
  for (let from = 0; from < nodes.length; from++) {
    const { character, tail } = nodes[from];
    const byTo = new Map<number, Map<number, RotationStep>>();
    table.set(from, byTo);
    for (const cycle of candidates[character]) {
      const out = evalCycle(cycle.skills, tail, o, cut);
      const to = node(otherCharacter(character), out.tail);
      let byDuration = byTo.get(to);
      if (!byDuration) byTo.set(to, (byDuration = new Map()));
      const cur = byDuration.get(out.duration);
      if (!cur || out.damage > cur.damage) byDuration.set(out.duration, { ...out, cycle, tailIn: tail });
    }
  }

  const edges: Edge[] = [];
  for (const [from, byTo] of table) {
    for (const [to, byDuration] of byTo) edges.push({ from, to, steps: [...byDuration.values()] });
  }
  const rotation = maxRatioLoop(nodes.length, edges);
  // 알파 태그부터 시작하도록 돌린다
  const firstAlpha = rotation.findIndex((e) => nodes[e.from].character === 'alpha');
  const steps = [...rotation.slice(firstAlpha), ...rotation.slice(0, firstAlpha)].map((e) => e.steps[0]);
  const best = makeRotation(steps);

  // 알파·베타 1태그씩 반복하는 사이클: 알파 노드 → 베타 노드 → 같은 알파 노드
  const pairs: Rotation[] = [];
  for (const [from, byTo] of table) {
    if (nodes[from].character !== 'alpha') continue;
    for (const [mid, byDurationA] of byTo) {
      const byDurationB = table.get(mid)?.get(from);
      if (!byDurationB) continue;
      for (const a of byDurationA.values()) {
        for (const b of byDurationB.values()) pairs.push(makeRotation([a, b]));
      }
    }
  }
  pairs.sort((x, y) => y.dps - x.dps);

  return {
    alphaCount: candidates.alpha.length,
    betaCount: candidates.beta.length,
    nodeCount: nodes.length,
    best,
    topPairs: pairs.slice(0, top),
  };
}

/** 1태그를 체인 단위로 끊어 읽기 쉽게: "터닝→휠 / 기가→점핑→어스" */
export function cycleLabel(skills: SkillCode[]): string {
  const units: string[] = [];
  for (let i = 0; i < skills.length; i++) {
    const prev = skills[i - 1];
    const name = SKILLS[skills[i]].short;
    if (prev && SKILLS[prev].chainNext === skills[i]) units[units.length - 1] += `→${name}`;
    else units.push(name);
  }
  return units.join(' / ');
}
