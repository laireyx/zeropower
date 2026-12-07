import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import { CHARACTER_NAME, SKILLS } from '../sim/skills.ts';
import type { ActionRole, QueuedAssist, SimResult, TimelineAction } from '../sim/types.ts';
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
const LABEL_WIDTH = 64;
/** 배율 1.0일 때 1ms당 픽셀 */
const BASE_SCALE = 0.32;
/** 커서에서 이 거리(px) 안에 있는 표시(태그 등)를 툴팁에 넣는다 */
const FLAG_HOVER_PX = 6;

interface Props {
  result: SimResult;
  /** 배율. 1이면 BASE_SCALE */
  zoom: number;
}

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

export function Timeline({ result, zoom }: Props) {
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
                {result.actions
                  .filter((a) => lane.roles.includes(a.role))
                  .map((a) => {
                    const w = Math.max(2, x(a.end - a.start));
                    return (
                      <div
                        key={a.id}
                        className={[
                          'block',
                          `role-${a.role}`,
                          `char-${a.character}`,
                          a.canceled && 'canceled',
                          a.cutByTag && 'cut-by-tag',

                          lockoutClass(a),
                          hover && covers(a, hover.t) && 'hovered',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ left: x(a.start), width: w }}
                      >
                        {a.skill && w >= ICON_SIZE + 2 && <SkillIcon code={a.skill} size={ICON_SIZE} />}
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
                        style={{ left: x(q.from), width: w }}
                      >
                        {w >= QUEUE_ICON_SIZE + 2 && <SkillIcon code={q.skill} size={QUEUE_ICON_SIZE} />}
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}

          {hover && <div className="hover-line" style={{ left: LABEL_WIDTH + x(hover.t) }} />}
        </div>
      </div>

      {hover && (
        <div ref={tipRef} className="timeline-tip" role="tooltip">
          <HoverDetails
            result={result}
            t={hover.t}
            flags={flags.filter((f) => Math.abs(x(f.t) - x(hover.t)) <= FLAG_HOVER_PX)}
            ctx={ctx}
          />
        </div>
      )}
    </>
  );
}

/** 커서 시각에 걸친 표시, 쿨타임 대기, 본체·어시스트 동작 */
function HoverDetails({ result, t, flags, ctx }: { result: SimResult; t: number; flags: Flag[]; ctx: NoteContext }) {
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
        </div>
      ))}
      {queued.map((q) => (
        <QueueDetails key={`q${q.triggeredBy}`} q={q} result={result} ctx={ctx} />
      ))}
      {flags.length + gaps.length + hits.length + queued.length === 0 && <div className="muted">동작 없음</div>}
    </>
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
