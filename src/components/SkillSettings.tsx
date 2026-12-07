import { assistDelayOf, skillDamage, skillDelay } from '../sim/engine.ts';
import { ALL_SKILLS, SKILLS } from '../sim/skills.ts';
import type { Delay, SkillCode, SkillOverride, SkillOverrides } from '../sim/types.ts';
import { fmtDamage } from './describe.ts';
import { SkillIcon } from './SkillIcon.tsx';

interface Props {
  overrides: SkillOverrides;
  onChange: (next: SkillOverrides) => void;
}

type Field = { kind: 'delay' | 'assistDelay'; key: keyof Delay } | { kind: 'damage' };

/** 바꾼 값이 기본값과 같으면 지운다 (피해량은 소수 첫째 자리까지만 본다) */
const same = (a: number, b: number) => Math.abs(a - b) < 0.05;

function withValue(cur: SkillOverride, field: Field, v: number | undefined): SkillOverride | undefined {
  const next: SkillOverride = { ...cur };
  if (field.kind === 'damage') {
    if (v === undefined) delete next.damage;
    else next.damage = v;
  } else {
    const delay: Partial<Delay> = { ...next[field.kind] };
    if (v === undefined) delete delay[field.key];
    else delay[field.key] = v;
    if (Object.keys(delay).length > 0) next[field.kind] = delay;
    else delete next[field.kind];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

/**
 * 스킬별 딜레이·피해량 표. 입력할 수 없는 칸은 회색. 입력값은 처음 값만 받고 이후로는 바뀐 값을 알린다.
 * 외부에서 값을 되돌리려면 key를 바꿔 다시 그린다
 */
export function SkillSettings({ overrides, onChange }: Props) {
  const o = { skillOverrides: overrides };
  const set = (code: SkillCode, field: Field, v: number | undefined) => {
    const next = { ...overrides };
    const value = withValue(overrides[code] ?? {}, field, v);
    if (value) next[code] = value;
    else delete next[code];
    onChange(next);
  };

  return (
    <div className="table-scroll">
      <table className="skill-settings">
        <thead>
          <tr>
            <th rowSpan={2} className="text">
              스킬
            </th>
            <th colSpan={2}>본체 딜레이 (ms)</th>
            <th colSpan={2}>어시스트 딜레이 (ms)</th>
            <th rowSpan={2}>피해량 (%)</th>
          </tr>
          <tr>
            <th>일반</th>
            <th>연계</th>
            <th>일반</th>
            <th>연계</th>
          </tr>
        </thead>
        <tbody>
          {ALL_SKILLS.map((def) => {
            const { code, chainNext, variantOf } = def;
            const main = skillDelay(code, o);
            const mainBase = skillDelay(code);
            const assist = variantOf ? undefined : assistDelayOf(code, o);
            const assistBase = assistDelayOf(code);
            // 어시스트 연계는 다음 스킬도 어시스트로 나갈 때만 쓴다
            const assistLink = assist && chainNext && SKILLS[chainNext].assistDelay;
            const cell = (field: Field, value: number | undefined, base: number | undefined, label: string) =>
              value === undefined || base === undefined ? (
                <td className="blocked" />
              ) : (
                <ValueCell
                  label={`${def.name} ${label}`}
                  value={value}
                  base={base}
                  step={field.kind === 'damage' ? 0.1 : 30}
                  onValue={(v) => set(code, field, v === undefined || same(v, base) ? undefined : v)}
                />
              );
            return (
              <tr key={code}>
                <td className={`text skill-name ${def.character ?? 'common'}`}>
                  <span>
                    <SkillIcon code={code} size={20} />
                    {def.name}
                  </span>
                </td>
                {variantOf ? (
                  <td className="blocked">{main.normal}</td>
                ) : (
                  cell({ kind: 'delay', key: 'normal' }, main.normal, mainBase.normal, '본체 일반 딜레이')
                )}
                {chainNext ? (
                  cell({ kind: 'delay', key: 'link' }, main.link, mainBase.link, '본체 연계 딜레이')
                ) : (
                  <td className="blocked" />
                )}
                {cell(
                  { kind: 'assistDelay', key: 'normal' },
                  assist?.normal,
                  assistBase?.normal,
                  '어시스트 일반 딜레이',
                )}
                {assistLink ? (
                  cell({ kind: 'assistDelay', key: 'link' }, assist.link, assistBase?.link, '어시스트 연계 딜레이')
                ) : (
                  <td className="blocked" />
                )}
                {variantOf ? (
                  <td className="blocked">{fmtDamage(skillDamage(code, o))}</td>
                ) : (
                  cell({ kind: 'damage' }, skillDamage(code, o), skillDamage(code), '피해량')
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

interface ValueCellProps {
  label: string;
  value: number;
  base: number;
  step: number;
  /** 비우거나 잘못된 값이면 undefined (기본값으로) */
  onValue: (v: number | undefined) => void;
}

function ValueCell({ label, value, base, step, onValue }: ValueCellProps) {
  const round = (n: number) => Number(n.toFixed(1));
  return (
    <td className={same(value, base) ? undefined : 'changed'}>
      <input
        type="number"
        aria-label={label}
        title={`기본값 ${round(base)}`}
        defaultValue={round(value)}
        min={0}
        step={step}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          onValue(Number.isFinite(v) && v >= 0 ? v : undefined);
        }}
      />
    </td>
  );
}
