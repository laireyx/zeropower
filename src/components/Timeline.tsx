import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import { BUFFS, CHARACTER_NAME, EGO_CODE, SKILLS } from '../sim/skills.ts';
import type {
  ActionRole,
  EgoTrigger,
  EgoTriggerResult,
  ExtraAttack,
  QueuedAssist,
  SimResult,
  TimelineAction,
} from '../sim/types.ts';
import {
  actionName,
  actionNotes,
  fmtDamage,
  fmtInt,
  lockoutFailed,
  lockoutOk,
  noteContext,
  ROLE_NAME,
  type NoteContext,
} from './describe.ts';
import { SkillIcon } from './SkillIcon.tsx';

/** queue: 그 줄 아래쪽 띠에 어시스트 큐에 들어가 있던 스킬을 그린다 */
const LANES: { name: string; roles: ActionRole[]; queue?: true }[] = [
  { name: '본체', roles: ['main'] },
  { name: '어시스트', roles: ['assist', 'wait'], queue: true },
];
const LABEL_STEPS = [100, 200, 500, 1000];
const ICON_SIZE = 22;
const QUEUE_ICON_SIZE = 14;
/** 블록을 1px 넓혀, 맞닿은 블록의 테두리가 한 줄로 겹치게 한다 */
const BORDER_OVERLAP = 1;
/** 추가 공격 줄의 아이콘. 커서가 아이콘 위에 있으면 툴팁에 넣는다 */
const EXTRA_ICON_SIZE = 18;
const LABEL_WIDTH = 64;
/** 배율 1.0일 때 1ms당 픽셀 */
const BASE_SCALE = 0.32;
/** 커서에서 이 거리(px) 안에 있는 표시(태그 등)를 툴팁에 넣는다 */
const FLAG_HOVER_PX = 6;

interface Props {
  result: SimResult;
  /** 배율. 1이면 BASE_SCALE */
  zoom: number;
  /** 에고 웨폰이 켜져 있으면: 본체·어시스트 스킬을 누를 때 그 스킬을 발동 스킬로 넣거나 뺀다 */
  onEgoTrigger?: (t: EgoTrigger) => void;
  /** 본체 스킬을 우클릭하면 그 스킬과 뒤에 이어지는 연계 스킬을 순서에서 뺀다 (입력 순서에서의 위치) */
  onRemove?: (seqIndex: number) => void;
}

const EGO_NOTE: Record<EgoTriggerResult['status'], string> = {
  fired: '에고 웨폰 발동',
  cooldown: '에고 웨폰 재발동 대기시간 중이라 발동하지 않음',
  missing: '',
};

interface Flag {
  t: number;
  kind: 'tag' | 'ready' | 'window' | 'end';
  label: string;
  title?: string;
}

interface Hover {
  /** 커서 위치의 시각 (ms) */
  t: number;
  clientX: number;
  clientY: number;
}

const laneOf = (a: TimelineAction) => LANES.findIndex((l) => l.roles.includes(a.role));
const covers = (a: TimelineAction, t: number) => a.start <= t && t < a.end;
const inQueue = (q: QueuedAssist, t: number) => q.from <= t && t < q.to;

export function Timeline({ result, zoom, onEgoTrigger, onRemove }: Props) {
  const scale = BASE_SCALE * zoom;
  const [hover, setHover] = useState<Hover | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rulerRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const hovering = hover !== null;

  // 스크롤하면 커서 아래 내용이 바뀌므로 툴팁을 닫는다. 다음 마우스 이동에서 다시 뜬다
  useEffect(() => {
    if (!hovering) return;
    const hide = () => setHover(null);
    window.addEventListener('scroll', hide, true);
    return () => window.removeEventListener('scroll', hide, true);
  }, [hovering]);

  // 툴팁은 커서 오른쪽 아래에 두고, 화면 밖으로 나가면 반대쪽으로 옮긴다
  useLayoutEffect(() => {
    const el = tipRef.current;
    if (!el || !hover) return;
    const { width, height } = el.getBoundingClientRect();
    const gap = 14;
    const margin = 8;
    const left =
      hover.clientX + gap + width <= window.innerWidth - margin ? hover.clientX + gap : hover.clientX - gap - width;
    const top =
      hover.clientY + gap + height <= window.innerHeight - margin ? hover.clientY + gap : hover.clientY - gap - height;
    el.style.transform = `translate(${Math.max(margin, left)}px, ${Math.max(margin, top)}px)`;
  }, [hover]);

  const end = Math.ceil((result.timelineEnd + 200) / 500) * 500;
  const width = end * scale;
  const x = (t: number) => t * scale;
  const labelStep = LABEL_STEPS.find((s) => s * scale >= 44) ?? 1000;
  const ctx = noteContext(result);
  const near = (a: number, b: number) => Math.abs(x(a) - x(b)) <= 40;

  const tags: Flag[] = result.cycles
    .slice(1)
    .map((p) => ({ t: p.start, kind: 'tag', label: `태그 ${fmtInt(p.start)}` }));
  const endFlag: Flag[] =
    result.duration > 0 ? [{ t: result.duration, kind: 'end', label: `끝 ${fmtInt(result.duration)}` }] : [];
  // 쉐레가 있는 1태그의 태그 가능 시각. 태그와 같은 시각이면 태그만 그린다
  const ready: Flag[] = result.lockouts
    .filter((l) => l.outcome !== 'notLast' && l.tagAvailable !== l.tagAt)
    .map((l) => ({ t: l.tagAvailable, kind: 'ready', label: `태그 가능 ${fmtInt(l.tagAvailable)}` }));
  // 어시스트 구간 끝. 다른 표시와 겹치면 빼고, 순서 끝과 같으면 그리지 않는다
  const windows: Flag[] = result.cycles
    .filter((p) => p.assistWindowEnd !== result.duration)
    .map((p) => ({
      t: p.assistWindowEnd,
      kind: 'window' as const,
      label: `${(p.assistWindowEnd - p.start) / 1000}s`,
      title: `${p.cycle}태그 어시스트 구간 끝`,
    }))
    .filter((w) => [...tags, ...ready].every((f) => !near(f.t, w.t)));
  const flags = [...tags, ...ready, ...windows, ...endFlag];
  // 표시와 겹치는 눈금 숫자는 숨긴다
  const ticks = Array.from({ length: Math.floor(end / labelStep) + 1 }, (_, i) => i * labelStep).filter((t) =>
    flags.every((f) => !near(f.t, t)),
  );

  const nearExtra = (e: ExtraAttack, t: number) => Math.abs(x(e.at) - x(t)) <= EXTRA_ICON_SIZE / 2 + 1;

  // 에고 웨폰을 발동시킨 동작
  const egoBy = new Map(result.egoTriggers.filter((t) => t.actionId !== undefined).map((t) => [t.actionId!, t]));
  /** 동작을 에고 웨폰 발동 스킬로 가리키는 값. 본체·어시스트만 (쉐도우 플래시는 빼고) */
  const egoTriggerOf = (a: TimelineAction): EgoTrigger | undefined => {
    if (a.skill && SKILLS[a.skill].egoWeapon === false) return undefined;
    if (a.role === 'main') return { role: 'main', seqIndex: a.seqIndex! };
    if (a.role !== 'assist' || a.triggeredBy === undefined) return undefined;
    const by = ctx.byId.get(a.triggeredBy);
    return by ? { role: 'assist', seqIndex: by.seqIndex! } : undefined;
  };

  const chains = chainGroups(result.actions);
  const inChain = new Set(chains.flat().map((a) => a.id));

  const lockoutClass = (a: TimelineAction) => {
    const l = ctx.lockoutBy.get(a.id);
    if (!l) return null;
    return lockoutOk(l) ? 'lockout lockout-ok' : lockoutFailed(l) ? 'lockout lockout-fail' : 'lockout';
  };

  const onMove = (e: MouseEvent) => {
    const ruler = rulerRef.current;
    const scroller = scrollRef.current;
    if (!ruler || !scroller) return;
    const t = (e.clientX - ruler.getBoundingClientRect().left) / scale;
    // 왼쪽 레인 이름 칸(스크롤해도 붙어 있음) 위에서는 띄우지 않는다
    const overLabel = e.clientX < scroller.getBoundingClientRect().left + LABEL_WIDTH;
    setHover(overLabel || t < 0 || t > end ? null : { t, clientX: e.clientX, clientY: e.clientY });
  };

  const markers = (
    <>
      {tags.map((f) => (
        <div key={`t${f.t}`} className="marker tag" style={{ left: x(f.t) }} />
      ))}
      {ready.map((f) => (
        <div key={`r${f.t}`} className="marker ready" style={{ left: x(f.t) }} />
      ))}
      {windows.map((f) => (
        <div key={`w${f.t}`} className="marker window" style={{ left: x(f.t) }} />
      ))}
      <div className="marker end" style={{ left: x(result.duration) }} />
    </>
  );

  return (
    <>
      <div className="timeline-scroll" ref={scrollRef}>
        <div
          className="timeline"
          style={{ gridTemplateColumns: `${LABEL_WIDTH}px ${width}px` }}
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        >
          <div className="lane-label" />
          <div className="ruler" ref={rulerRef} style={{ '--minor': `${100 * scale}px` } as CSSProperties}>
            {ticks.map((t) => (
              <span key={t} className="tick" style={{ left: x(t) }}>
                {fmtInt(t)}
              </span>
            ))}
            {flags.map((f) => (
              <span key={`${f.kind}${f.t}`} className={`flag ${f.kind}`} style={{ left: x(f.t) }}>
                {f.label}
              </span>
            ))}
          </div>

          {LANES.map((lane) => (
            <div key={lane.name} className="lane-row">
              <div className={lane.queue ? 'lane-label with-queue' : 'lane-label'}>
                {lane.name}
                {lane.queue && <small>큐</small>}
              </div>
              <div className={lane.queue ? 'lane with-queue' : 'lane'}>
                {markers}
                {lane.roles.includes('main') &&
                  result.actions
                    .filter((a) => a.cooldownWait)
                    .map((a) => (
                      <div
                        key={`cd${a.id}`}
                        className="cooldown-gap"
                        style={{ left: x(a.start - a.cooldownWait!), width: Math.max(2, x(a.cooldownWait!)) }}
                      />
                    ))}
                {lane.roles.includes('main') &&
                  chains.map((g) => (
                    <div
                      key={`chain${g[0].id}`}
                      className={`chain-frame char-${g[0].character}`}
                      style={{ left: x(g[0].start), width: x(g.at(-1)!.end - g[0].start) + BORDER_OVERLAP }}
                    />
                  ))}
                {result.actions
                  .filter((a) => lane.roles.includes(a.role))
                  .map((a) => {
                    const w = Math.max(2, x(a.end - a.start));
                    const ego = egoBy.get(a.id);
                    const trigger = onEgoTrigger && egoTriggerOf(a);
                    const pick = trigger && onEgoTrigger;
                    const removable = onRemove && a.role === 'main' && a.seqIndex !== undefined;
                    return (
                      <div
                        key={a.id}
                        onClick={pick ? () => pick(trigger) : undefined}
                        onContextMenu={
                          removable
                            ? (e) => {
                                e.preventDefault();
                                setHover(null);
                                onRemove(a.seqIndex!);
                              }
                            : undefined
                        }
                        className={[
                          'block',
                          `role-${a.role}`,
                          `char-${a.character}`,
                          a.canceled && 'canceled',
                          a.cutByTag && 'cut-by-tag',
                          inChain.has(a.id) && 'in-chain',

                          lockoutClass(a),
                          trigger && 'ego-pickable',
                          ego && `ego-${ego.status}`,
                          hover && covers(a, hover.t) && 'hovered',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ left: x(a.start), width: w + BORDER_OVERLAP }}
                      >
                        {a.skill && w >= ICON_SIZE + 2 && <SkillIcon code={a.skill} size={ICON_SIZE} />}
                        {ego && (
                          <span className="ego-badge">
                            <SkillIcon code={EGO_CODE[ego.character!]} size={12} />
                          </span>
                        )}
                      </div>
                    );
                  })}
                {lane.queue &&
                  result.queue.map((q) => {
                    const w = Math.max(2, x(q.to - q.from));
                    return (
                      <div
                        key={`q${q.triggeredBy}`}
                        className={[
                          'block',
                          'queue-block',
                          `char-${q.character}`,
                          `queue-${q.outcome}`,
                          hover && inQueue(q, hover.t) && 'hovered',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ left: x(q.from), width: w + BORDER_OVERLAP }}
                      >
                        {w >= QUEUE_ICON_SIZE + 2 && <SkillIcon code={q.skill} size={QUEUE_ICON_SIZE} />}
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}

          {/* 순서와 별개로 일어나는 추가타 (기원 추가 타격, 쉐도우 플래시 검격, 에고 웨폰): 래피드 타임을 일으킨다. 항상 그린다 */}
          <div className="lane-row">
            <div className="lane-label">추가타</div>
            <div className="lane extra-lane">
              {markers}
              {result.extraAttacks.map((e, i) => (
                <div
                  key={i}
                  className={[
                    'extra-hit',
                    `src-${e.source}`,
                    `extra-${e.source === 'sfAlpha' || e.source === 'sfBeta' ? 'flash' : e.source === 'rhinne' ? 'rhinne' : 'ego'}`,
                    hover && nearExtra(e, hover.t) && 'hovered',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  style={{ left: x(e.at) }}
                >
                  <SkillIcon code={e.source} size={EXTRA_ICON_SIZE} />
                </div>
              ))}
            </div>
          </div>

          {hover && <div className="hover-line" style={{ left: LABEL_WIDTH + x(hover.t) }} />}
        </div>
      </div>

      {hover && (
        <div ref={tipRef} className="timeline-tip" role="tooltip">
          <HoverDetails
            result={result}
            t={hover.t}
            flags={flags.filter((f) => Math.abs(x(f.t) - x(hover.t)) <= FLAG_HOVER_PX)}
            extras={result.extraAttacks.filter((e) => nearExtra(e, hover.t))}
            egoBy={egoBy}
            canPick={(a) => onEgoTrigger !== undefined && egoTriggerOf(a) !== undefined}
            canRemove={(a) => onRemove !== undefined && a.role === 'main' && a.seqIndex !== undefined}
            ctx={ctx}
          />
        </div>
      )}
    </>
  );
}

/** 커서 시각에 걸친 표시, 쿨타임 대기, 본체·어시스트 동작, 추가 공격 */
function HoverDetails({
  result,
  t,
  flags,
  extras,
  egoBy,
  canPick,
  canRemove,
  ctx,
}: {
  result: SimResult;
  t: number;
  flags: Flag[];
  extras: ExtraAttack[];
  egoBy: Map<number, EgoTriggerResult>;
  canPick: (a: TimelineAction) => boolean;
  canRemove: (a: TimelineAction) => boolean;
  ctx: NoteContext;
}) {
  const cycle = result.cycles.find((p) => p.start <= t && t < p.tagOut);
  const gaps = result.actions.filter((a) => a.cooldownWait && a.start - a.cooldownWait <= t && t < a.start);
  const hits = result.actions.filter((a) => covers(a, t)).sort((a, b) => laneOf(a) - laneOf(b));
  const queued = result.queue.filter((q) => inQueue(q, t));

  return (
    <>
      <div className="tip-time">
        {fmtInt(Math.round(t))}ms
        {cycle && (
          <span className="muted">
            {' '}
            · {cycle.cycle}태그 {CHARACTER_NAME[cycle.main]}
          </span>
        )}
      </div>
      {flags.map((f) => (
        <div key={`${f.kind}${f.t}`} className={`tip-flag ${f.kind}`}>
          <strong>{f.label}</strong>
          {f.title && <div>{f.title}</div>}
        </div>
      ))}
      {gaps.map((a) => (
        <div key={`cd${a.id}`} className="tip-gap">
          {actionName(a)}: 쿨타임이 돌 때까지 {fmtInt(a.cooldownWait!)}ms 기다림
        </div>
      ))}
      {hits.map((a) => (
        <div key={a.id} className={`tip-action char-${a.character}`}>
          <div className="tip-head">
            {a.skill && <SkillIcon code={a.skill} size={18} />}
            <strong>{actionName(a)}</strong>
            <span className="muted">
              {CHARACTER_NAME[a.character]} {ROLE_NAME[a.role]}
            </span>
          </div>
          <div>
            {fmtInt(a.start)} – {fmtInt(a.end)}ms ({fmtInt(a.end - a.start)}ms)
            {a.naturalEnd !== a.end && <span className="muted"> · 원래 {fmtInt(a.naturalEnd - a.start)}ms</span>}
          </div>
          {a.role !== 'wait' && <div>피해량 {fmtDamage(a.damage)}%</div>}
          {actionNotes(a, ctx).map((n) => (
            <div key={n} className="tip-note">
              {n}
            </div>
          ))}
          {egoBy.has(a.id) && (
            <div className={egoBy.get(a.id)!.status === 'fired' ? 'tip-note' : 'tip-gap'}>
              {EGO_NOTE[egoBy.get(a.id)!.status]}
            </div>
          )}
          {canPick(a) && (
            <div className="tip-note">눌러서 에고 웨폰 발동 스킬로 {egoBy.has(a.id) ? '취소' : '지정'}</div>
          )}
          {canRemove(a) && (
            <div className="tip-note">
              우클릭해서 순서에서 빼기{chainFollows(result, a) && ' (뒤에 이어진 연계 스킬도 함께)'}
            </div>
          )}
        </div>
      ))}
      {queued.map((q) => (
        <QueueDetails key={`q${q.triggeredBy}`} q={q} result={result} ctx={ctx} />
      ))}
      {extras.map((e, i) => (
        <ExtraDetails key={`x${i}`} e={e} ctx={ctx} />
      ))}
      {flags.length + gaps.length + hits.length + queued.length + extras.length === 0 && (
        <div className="muted">동작 없음</div>
      )}
    </>
  );
}

/**
 * 본체 동작을 연계 묶음으로 나눈다: 순서에서 바로 앞 스킬의 다음 연계인 스킬은 앞 스킬과 같은 묶음.
 * 스킬이 둘 이상인 묶음만 돌려준다
 */
function chainGroups(actions: TimelineAction[]): TimelineAction[][] {
  const main = actions.filter((a) => a.role === 'main').sort((a, b) => a.seqIndex! - b.seqIndex!);
  const groups: TimelineAction[][] = [];
  main.forEach((a, i) => {
    const prev = main[i - 1];
    const linked = prev?.skill !== undefined && a.skill !== undefined && SKILLS[prev.skill].chainNext === a.skill;
    if (linked) groups.at(-1)!.push(a);
    else groups.push([a]);
  });
  return groups.filter((g) => g.length > 1);
}

/** 순서에서 이 본체 동작 바로 뒤의 스킬이 이 스킬의 다음 연계인지 */
function chainFollows(result: SimResult, a: TimelineAction): boolean {
  const next = result.actions.find((n) => n.role === 'main' && n.seqIndex === a.seqIndex! + 1);
  return a.skill !== undefined && next?.skill !== undefined && SKILLS[a.skill].chainNext === next.skill;
}

const seconds = (ms: number) => `${Number((ms / 1000).toFixed(2))}`;

/** 추가 공격: 무엇이 일으켰는지, 래피드 타임으로 줄어든 남은 쿨타임 */
function ExtraDetails({ e, ctx }: { e: ExtraAttack; ctx: NoteContext }) {
  const by = e.triggeredBy === undefined ? undefined : ctx.byId.get(e.triggeredBy);
  const what = e.character ? `공격 ${e.hit}회째` : e.hit !== undefined ? `폭파 검격 ${e.hit}회째` : '추가 타격';
  const name = BUFFS[e.source].name;
  // 순서에 넣은 쉐도우 플래시의 검격
  const inTotal = by?.skill !== undefined && SKILLS[by.skill].detonates !== undefined;
  return (
    <div className={`tip-action tip-extra src-${e.source}`}>
      <div className="tip-head">
        <SkillIcon code={e.source} size={18} />
        <strong>{name}</strong>
        <span className="muted">{what}</span>
      </div>
      <div>
        {fmtInt(e.at)}ms
        {e.damage > 0 && (
          <span className="muted">
            {' '}
            · 피해량 {fmtDamage(e.damage)}% ({inTotal ? '폭파 피해량에 포함' : '합계에 넣지 않음'})
          </span>
        )}
      </div>
      {by && (
        <div className="tip-note">
          ← {by.label} {fmtInt(by.start)}ms
        </div>
      )}
      <div>래피드 타임: {e.cooldowns.length === 0 && <span className="muted">돌고 있는 쿨타임 없음</span>}</div>
      {e.cooldowns.map((c) => (
        <div key={c.skill} className="tip-head tip-cooldown">
          <SkillIcon code={c.skill} size={16} />
          {SKILLS[c.skill].name} {seconds(c.before)} → <b>{seconds(c.after)}</b>초
        </div>
      ))}
    </div>
  );
}

/** 어시스트 큐에 들어가 있던 스킬: 언제부터 언제까지, 어떻게 나갔는지 */
function QueueDetails({ q, result, ctx }: { q: QueuedAssist; result: SimResult; ctx: NoteContext }) {
  const by = ctx.byId.get(q.triggeredBy);
  // 큐가 넘쳐 앞 동작을 캔슬하고 나간 경우
  const overflow =
    q.outcome === 'started' && result.actions.some((a) => a.canceled && a.character === q.character && a.end === q.to);
  const outcome = {
    started: `${fmtInt(q.to)}ms에 나감${overflow ? ' (큐가 넘쳐 앞 동작을 캔슬)' : ''}`,
    expired: `나갈 차례가 어시스트 구간 끝(${fmtInt(q.to)}ms)보다 늦어 사라짐`,
    tag: `나가기 전에 ${fmtInt(q.to)}ms 태그로 사라짐`,
  }[q.outcome];
  return (
    <div className={`tip-action tip-queue char-${q.character}`}>
      <div className="tip-head">
        <SkillIcon code={q.skill} size={18} />
        <strong>{SKILLS[q.skill].name}</strong>
        <span className="muted">{CHARACTER_NAME[q.character]} 어시스트 큐</span>
      </div>
      <div>
        {fmtInt(q.from)} – {fmtInt(q.to)}ms 큐에서 기다림 ({fmtInt(q.to - q.from)}ms)
      </div>
      {by && (
        <div className="tip-note">
          ← {by.label} {fmtInt(by.start)}ms
        </div>
      )}
      <div className={q.outcome === 'started' ? 'tip-note' : 'tip-gap'}>{outcome}</div>
    </div>
  );
}
