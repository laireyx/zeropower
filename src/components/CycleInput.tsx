import { Fragment } from 'react';
import { skillDelay } from '../sim/engine.ts';
import {
  appendPreset,
  BUFFS,
  chainSets,
  cycleTerm,
  EGO_SUMMARY,
  isPlant,
  lastForChain,
  PALETTE,
  PRESETS,
  removeLastChain,
  removeWithChain,
  restOfChain,
  SKILLS,
} from '../sim/skills.ts';
import type { ShadowFlash, SimResult, SkillCode, SkillOverrides } from '../sim/types.ts';
import { delayText, fmtInt, lockoutFailed, lockoutOk, lockoutText } from './describe.ts';
import { SkillIcon } from './SkillIcon.tsx';

interface Props {
  sequence: SkillCode[];
  result: SimResult;
  onChange: (next: SkillCode[]) => void;
  /** 초월자 륀느의 기원 버프 */
  rhinne: boolean;
  onRhinneChange: (on: boolean) => void;
  /** 에고 웨폰: 켜면 타임라인에서 발동 스킬을 고른다 */
  egoWeapon: boolean;
  /** 발동한 에고 웨폰 수 */
  egoCount: number;
  onEgoWeaponChange: (on: boolean) => void;
  /** 쉐도우 플래시 폭파 (알파·베타 중 하나만) */
  shadowFlash: ShadowFlash | undefined;
  onShadowFlashChange: (next: ShadowFlash | undefined) => void;
  /** 고급 설정의 스킬 값 (툴팁의 딜레이) */
  skillOverrides?: SkillOverrides;
}

/** 프리셋 줄: 알파, 베타 */
const PRESET_ROWS = [PRESETS.alpha, PRESETS.beta];

/** 체인 버튼 툴팁: 체인의 스킬마다 딜레이·쿨타임, 다음에 들어갈 스킬은 ▶. rest는 Ctrl+클릭하면 들어갈 스킬들 */
function chainTitle(chain: SkillCode[], rest: SkillCode[], skillOverrides: SkillOverrides | undefined): string {
  const next = rest[0];
  const lines = chain.map((code) => {
    const def = SKILLS[code];
    const cooldown = def.cooldown ? `, 재사용 대기시간 ${def.cooldown / 1000}초` : '';
    const d = skillDelay(code, { skillOverrides });
    const delay = def.lockout ? `후딜 ${fmtInt(d.normal)}ms 동안 조작불능` : `딜레이 ${delayText(d)}ms`;
    return `${code === next ? '▶' : '·'} ${def.name} (${delay}${cooldown})`;
  });
  const common =
    SKILLS[next].character === undefined
      ? '\n공용 스킬: 그때의 본체가 쓰고 태그하지 않음. 1태그 마지막에 쓰면 후딜 도중 태그 가능해질 때 태그로 캔슬 (쉐레 캔슬)'
      : '';
  const base = SKILLS[chain[0]].variantOf;
  const variant = base
    ? `\n${SKILLS[chain[0]].name}: 같은 ${SKILLS[base].name} 스킬을 다른 딜레이로 쓰는 경우. 재사용 대기시간은 같이 돈다`
    : '';
  const flash = isPlant(chain[0])
    ? '\n설치한 뒤 다른 스킬을 써도 다음은 폭파. 설치와 폭파 검격 3회가 래피드 타임을 일으킴'
    : '';
  const all = rest.length > 1 ? `\nCtrl+클릭하면 ${rest.map((code) => SKILLS[code].name).join(' → ')} 모두 추가` : '';
  return `${lines.join('\n')}${common}${variant}${flash}\n누르면 ${SKILLS[next].name} 추가${all}`;
}

/** 쉐도우 플래시 버튼: 꺼짐 → 알파 → 베타 → 꺼짐 */
function nextShadowFlash(cur: ShadowFlash | undefined): ShadowFlash | undefined {
  return cur === undefined ? 'sfAlpha' : cur === 'sfAlpha' ? 'sfBeta' : undefined;
}

function shadowFlashTitle(cur: ShadowFlash | undefined): string {
  const next = nextShadowFlash(cur);
  const now = cur ? `${BUFFS[cur].name} 켜짐\n${BUFFS[cur].summary}` : '쉐도우 플래시 꺼짐';
  return `${now}\n눌러서 ${next ? BUFFS[next].name : '끄기'}`;
}

export function CycleInput({
  sequence,
  result,
  onChange,
  rhinne,
  onRhinneChange,
  egoWeapon,
  egoCount,
  onEgoWeaponChange,
  shadowFlash,
  onShadowFlashChange,
  skillOverrides,
}: Props) {
  const mainBySeq = new Map(result.actions.filter((a) => a.role === 'main').map((a) => [a.seqIndex!, a]));
  const lockoutBy = new Map(result.lockouts.map((l) => [l.actionId, l]));

  /** i번째 스킬 앞에 그릴 구분선 */
  const dividerBefore = (i: number) => {
    const cycle = result.cycles.find((p) => i >= p.firstIndex && i < p.firstIndex + p.skillCount);
    if (!cycle || i === 0) return null;
    if (i === cycle.firstIndex) {
      return (
        <li className="divider tag" aria-label={`태그 ${fmtInt(cycle.start)}ms`}>
          <span>태그</span>
          <small>{fmtInt(cycle.start)}</small>
        </li>
      );
    }
    const cur = mainBySeq.get(i);
    const prev = mainBySeq.get(i - 1);
    // 어시스트 구간이 끝난 뒤의 스킬은 어시스트를 부르지 않는다
    const windowEnd = cycle.assistWindowEnd;
    if (cur && prev && prev.start < windowEnd && cur.start >= windowEnd) {
      return (
        <li className="divider window" aria-label="어시스트 구간 끝">
          <span>{(windowEnd - cycle.start) / 1000}s</span>
        </li>
      );
    }
    return null;
  };

  /** 순서의 i번째 스킬 */
  const sequenceItem = (i: number) => {
    const code = sequence[i];
    const a = mainBySeq.get(i);
    const lockout = a && lockoutBy.get(a.id);
    const className = [
      'sequence-item',
      a?.cooldownWait && 'cooldown-wait',
      lockout && lockoutOk(lockout) && 'lockout-ok',
      lockout && lockoutFailed(lockout) && 'lockout-fail',
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <li>
        <button
          type="button"
          className={className}
          onContextMenu={(e) => {
            e.preventDefault();
            onChange(removeWithChain(sequence, i));
          }}
          title={`${SKILLS[code].name}${a ? `\n${fmtInt(a.start)}ms 시전 · 딜레이 ${a.naturalEnd - a.start}ms` : ''}${a?.cooldownWait ? `\n쿨타임이 돌 때까지 ${fmtInt(a.cooldownWait)}ms 기다림` : ''}${lockout ? `\n${lockoutText(lockout)}` : ''}\n우클릭해서 삭제${SKILLS[code].chainNext !== undefined && SKILLS[code].chainNext === sequence[i + 1] ? ' (뒤에 이어진 연계 스킬도 함께)' : ''}`}
          aria-label={`${i + 1}번째 ${SKILLS[code].name}, 우클릭해서 삭제`}
        >
          <SkillIcon code={code} />
          <small>{a ? a.naturalEnd - a.start : ''}</small>
        </button>
      </li>
    );
  };

  /** 태그마다 사이클 용어 (예: 윈문윈롤 + 휠브휠브어) */
  const term = result.cycles
    .map((c) => cycleTerm(sequence.slice(c.firstIndex, c.firstIndex + c.skillCount)))
    .join(' + ');

  return (
    <section className="panel cycle-input">
      <div className="palette" aria-label="스킬">
        {PALETTE.map((chains, ci) => (
          <div key={ci} className="palette-group">
            {chains.map((chain) => {
              // 버튼은 상태 없이 순서만 보고 다음 연계를 정한다
              const rest = restOfChain(chain, lastForChain(chain, sequence));
              const next = rest[0];
              return (
                <button
                  key={chain[0]}
                  type="button"
                  className="icon-button chain-button"
                  onClick={(e) => onChange([...sequence, ...(e.ctrlKey ? rest : [next])])}
                  title={chainTitle(chain, rest, skillOverrides)}
                  aria-label={`${SKILLS[next].name} 추가`}
                >
                  {/* (벽) 버튼은 다음 연계(롤링 어썰터)를 보여 줄 때도 표시를 남긴다 */}
                  <SkillIcon code={next} badge={SKILLS[chain[0]].variantLabel} />
                  {chain.length > 1 && (
                    <span className="chain-steps" aria-hidden="true">
                      {chain.map((code) => (
                        <i key={code} className={code === next ? 'next' : undefined} />
                      ))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="buff-row">
        <button
          type="button"
          className="icon-button buff-toggle"
          aria-pressed={rhinne}
          aria-label={BUFFS.rhinne.name}
          onClick={() => onRhinneChange(!rhinne)}
          title={`${BUFFS.rhinne.name} ${rhinne ? '켜짐' : '꺼짐'}\n${BUFFS.rhinne.summary}\n눌러서 ${rhinne ? '끄기' : '켜기'}`}
        >
          <SkillIcon code="rhinne" />
        </button>
        {/* 에고 웨폰: 알파·베타 아이콘을 반씩. 어느 쪽이 나가는지는 고른 스킬의 캐릭터로 정한다 */}
        <button
          type="button"
          className="icon-button buff-toggle"
          aria-pressed={egoWeapon}
          aria-label="에고 웨폰"
          onClick={() => onEgoWeaponChange(!egoWeapon)}
          title={`에고 웨폰 ${egoWeapon ? `켜짐 (${egoCount > 0 ? `${egoCount}회 발동` : '타임라인에서 스킬 선택'})` : '꺼짐'}\n${EGO_SUMMARY}\n눌러서 ${egoWeapon ? '끄기' : '켜기'}`}
        >
          <span className="split-icon" style={{ width: 32, height: 32 }}>
            <SkillIcon code="egoAlpha" />
            <SkillIcon code="egoBeta" />
          </span>
        </button>
        {/* 한 버튼으로 누를 때마다 꺼짐 → 알파 → 베타 → 꺼짐 */}
        <button
          type="button"
          className="icon-button buff-toggle"
          aria-pressed={shadowFlash !== undefined}
          aria-label={shadowFlash ? BUFFS[shadowFlash].name : '쉐도우 플래시'}
          onClick={() => onShadowFlashChange(nextShadowFlash(shadowFlash))}
          title={shadowFlashTitle(shadowFlash)}
        >
          <SkillIcon code={shadowFlash ?? 'sfAlpha'} />
        </button>
        <div className="palette-presets">
          {PRESET_ROWS.map((presets, i) => (
            <div key={i} className="preset-row">
              {presets.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  className="text-button"
                  onClick={() => onChange(appendPreset(sequence, p))}
                >
                  + {p.name}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="sequence-row">
        <div className="sequence-main">
          {term && (
            <p className="cycle-term" aria-label="사이클 용어">
              {term}
            </p>
          )}
          <ol className="sequence" aria-label="스킬 순서">
            {sequence.length === 0 && (
              <li className="sequence-empty">스킬 클릭으로 추가(Ctrl + 클릭시 콤비네이션 스킬 전부 추가)</li>
            )}
            {chainSets(sequence).map((set) => (
              <Fragment key={set[0]}>
                {dividerBefore(set[0])}
                {/* 1타만 넣어도 바로 묶는다. 공용 스킬(쉐도우 레인)은 연계도 캐릭터 색도 없어서 묶지 않는다 */}
                {SKILLS[sequence[set[0]]].character === undefined ? (
                  sequenceItem(set[0])
                ) : (
                  <li className={`sequence-chain char-${SKILLS[sequence[set[0]]].character}`}>
                    <ol aria-label="연계">
                      {set.map((i) => (
                        <Fragment key={i}>
                          {/* 어시스트 구간은 연계 도중에도 끝난다 */}
                          {i !== set[0] && dividerBefore(i)}
                          {sequenceItem(i)}
                        </Fragment>
                      ))}
                    </ol>
                  </li>
                )}
              </Fragment>
            ))}
          </ol>
        </div>
        <div className="sequence-actions">
          <button
            type="button"
            className="text-button"
            onClick={(e) => onChange(e.ctrlKey ? removeLastChain(sequence) : sequence.slice(0, -1))}
            disabled={sequence.length === 0}
            title={'마지막 스킬 지우기\nCtrl+클릭하면 마지막 연계 한 세트 지우기'}
          >
            지우기
          </button>
          <button
            type="button"
            className="text-button"
            onClick={() => onChange([])}
            disabled={sequence.length === 0}
            title="순서 전체 지우기"
          >
            초기화
          </button>
        </div>
      </div>
    </section>
  );
}
