import { useState } from 'react';
import { ActionTable } from './components/ActionTable.tsx';
import { CycleInput } from './components/CycleInput.tsx';
import { fmtDamage, fmtInt, lockoutFailed, lockoutOk, lockoutText, overrideCount } from './components/describe.ts';
import { OptionsPanel } from './components/OptionsPanel.tsx';
import { SkillSettings } from './components/SkillSettings.tsx';
import { Timeline } from './components/Timeline.tsx';
import { DEFAULT_OPTIONS, simulate } from './sim/engine.ts';
import { CHARACTER_NAME, removeWithChain, SKILLS } from './sim/skills.ts';
import type { EgoTrigger, SkillCode } from './sim/types.ts';
import './App.css';

/**
 * 순서가 바뀌면 에고 웨폰을 발동시킨 스킬의 위치를 맞춘다: 뒤에 붙이면 그대로, 이어진 스킬 몇 개를 지우면 그 스킬은
 * 빼고 뒤는 당기고, 그 밖에는 모두 지운다
 */
function remapEgoTriggers(triggers: EgoTrigger[], prev: SkillCode[], next: SkillCode[]): EgoTrigger[] {
  if (prev.every((c, i) => next[i] === c)) return triggers;
  const count = prev.length - next.length;
  const removed = prev.findIndex((c, i) => next[i] !== c);
  if (count <= 0 || prev.slice(removed + count).some((c, i) => next[removed + i] !== c)) return [];
  return triggers
    .filter((t) => t.seqIndex < removed || t.seqIndex >= removed + count)
    .map((t) => (t.seqIndex >= removed + count ? { ...t, seqIndex: t.seqIndex - count } : t));
}

const sameTrigger = (a: EgoTrigger, b: EgoTrigger) => a.role === b.role && a.seqIndex === b.seqIndex;

function App() {
  const [sequence, setSequence] = useState<SkillCode[]>([]);
  const [options, setOptions] = useState(DEFAULT_OPTIONS);
  const [optionsVersion, setOptionsVersion] = useState(0);
  const [zoom, setZoom] = useState(1);

  const result = simulate({ sequence, options });

  const changeSequence = (next: SkillCode[]) => {
    if (options.egoTriggers?.length) {
      setOptions({ ...options, egoTriggers: remapEgoTriggers(options.egoTriggers, sequence, next) });
    }
    setSequence(next);
  };
  /** 에고 웨폰을 켠 상태에서 타임라인의 스킬을 누르면 그 스킬을 발동 스킬로 넣거나 뺀다 */
  const toggleEgoTrigger = (t: EgoTrigger) => {
    const cur = options.egoTriggers ?? [];
    const next = cur.some((c) => sameTrigger(c, t)) ? cur.filter((c) => !sameTrigger(c, t)) : [...cur, t];
    setOptions({ ...options, egoTriggers: next });
  };
  const cooldownWaits = result.actions.filter((a) => a.cooldownWait);

  return (
    <>
      <header className="app-header">
        <h1>제로 스킬 사이클</h1>
        <dl className="stats">
          <div>
            <dt>길이</dt>
            <dd>
              {fmtInt(result.duration)}
              <small>ms</small>
            </dd>
          </div>
          <div>
            <dt>피해량</dt>
            <dd>
              {fmtDamage(result.totalDamage)}
              <small>%</small>
            </dd>
          </div>
          <div>
            <dt>초당</dt>
            <dd>
              {fmtInt(result.dps)}
              <small>%/s</small>
            </dd>
          </div>
        </dl>
      </header>

      <CycleInput
        sequence={sequence}
        result={result}
        onChange={changeSequence}
        rhinne={options.rhinne}
        skillOverrides={options.skillOverrides}
        onRhinneChange={(rhinne) => setOptions({ ...options, rhinne })}
        egoWeapon={options.egoWeapon ?? false}
        egoCount={result.egoTriggers.filter((t) => t.status === 'fired').length}
        onEgoWeaponChange={(egoWeapon) => setOptions({ ...options, egoWeapon })}
        shadowFlash={options.shadowFlash}
        onShadowFlashChange={(shadowFlash) => setOptions({ ...options, shadowFlash })}
      />

      <section className="panel">
        <header className="section-header">
          <h2>타임라인</h2>
          <label className="zoom-field">
            배율
            <input
              type="number"
              defaultValue="1.0"
              min={0.2}
              max={5}
              step={0.1}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                if (Number.isFinite(v) && v >= 0.2 && v <= 5) setZoom(v);
              }}
            />
            x
          </label>
        </header>
        <Timeline
          result={result}
          zoom={zoom}
          onEgoTrigger={options.egoWeapon ? toggleEgoTrigger : undefined}
          onRemove={(i) => changeSequence(removeWithChain(sequence, i))}
        />
        {result.lockouts.length > 0 && (
          <ul className="lockout-notes" aria-label="쉐레 캔슬 판정">
            {result.lockouts.map((l) => {
              const state = lockoutOk(l) ? 'ok' : lockoutFailed(l) ? 'fail' : 'info';
              return (
                <li key={l.actionId} className={`lockout-note ${state}`}>
                  <strong>
                    {l.cycle}태그 {CHARACTER_NAME[l.character]} {SKILLS[l.skill].name} {fmtInt(l.cast)}ms
                  </strong>
                  {' · '}
                  {lockoutText(l)}
                </li>
              );
            })}
          </ul>
        )}
        {cooldownWaits.length > 0 && (
          <p className="note">
            쿨타임이 돌지 않아 기다린 스킬이 {cooldownWaits.length}개 있습니다 (합계{' '}
            {fmtInt(cooldownWaits.reduce((sum, a) => sum + a.cooldownWait!, 0))}ms).
          </p>
        )}
        {result.dropped.length > 0 && (
          <p className="note">
            큐에 들어갔지만 나가지 못하고 사라진 어시스트가 {result.dropped.length}개 있습니다 (어시스트 구간 끝 뒤에
            나갈 차례 {result.dropped.filter((d) => d.reason === 'expired').length}개, 나가기 전에 태그{' '}
            {result.dropped.filter((d) => d.reason === 'tag').length}개).
          </p>
        )}
      </section>

      <details className="panel" open>
        <summary>설정</summary>
        <div className="details-body">
          <OptionsPanel key={optionsVersion} options={options} onChange={setOptions} />
          <details className="advanced">
            <summary>
              고급 설정
              {overrideCount(options.skillOverrides) > 0 && (
                <small className="muted"> · 바꾼 값 {overrideCount(options.skillOverrides)}개</small>
              )}
            </summary>
            <div className="details-body">
              <p className="muted advanced-help">
                스킬별 딜레이와 피해량. 기본값은 딜레이가 풀공속·6차 기준(디시 제로파워 갤 3718), 피해량이 HEXA 30레벨
                기준입니다. 쉐도우 플래시 딜레이는 게임 데이터의 동작 길이로 계산한 값입니다. 바꾼 칸은 색이 바뀌고,
                칸에 마우스를 올리면 기본값이 보입니다. 비우면 기본값으로 돌아갑니다.
              </p>
              <SkillSettings
                key={optionsVersion}
                overrides={options.skillOverrides ?? {}}
                onChange={(skillOverrides) => setOptions({ ...options, skillOverrides })}
              />
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setOptions({ ...options, skillOverrides: {} });
                  setOptionsVersion(optionsVersion + 1);
                }}
              >
                스킬 값만 기본값으로
              </button>
            </div>
          </details>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setOptions(DEFAULT_OPTIONS);
              setOptionsVersion(optionsVersion + 1);
            }}
          >
            기본값으로
          </button>
        </div>
      </details>

      <details className="panel">
        <summary>동작 목록</summary>
        <div className="details-body">
          <ActionTable result={result} />
        </div>
      </details>
    </>
  );
}

export default App;
