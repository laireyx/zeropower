import { reducedCooldown } from '../sim/engine.ts';
import { ALL_SKILLS } from '../sim/skills.ts';
import type { SimOptions } from '../sim/types.ts';

interface Props {
  options: SimOptions;
  onChange: (next: SimOptions) => void;
}

/** 쿨타임이 있는 스킬의 기본 쿨타임 (ms) */
const BASE_COOLDOWNS = [...new Set(ALL_SKILLS.map((s) => s.cooldown).filter((c) => c !== undefined))].sort(
  (a, b) => a - b,
);

const seconds = (ms: number) => `${Number((ms / 1000).toFixed(2))}`;

/** 입력값은 처음 값만 받고 이후로는 바뀐 값을 알린다. 외부에서 값을 되돌리려면 key를 바꿔 다시 그린다 */
export function OptionsPanel({ options, onChange }: Props) {
  const set = <K extends keyof SimOptions>(key: K, value: SimOptions[K]) => onChange({ ...options, [key]: value });

  return (
    <div className="options-grid">
      <fieldset>
        <legend>재사용 대기시간 감소</legend>
        <NumberField
          label="고정 감소"
          unit="초"
          value={options.cooldownReduction}
          min={0}
          max={30}
          step={1}
          onValue={(v) => set('cooldownReduction', v)}
        />
        <NumberField
          label="% 감소"
          unit="%"
          value={options.cooldownPercent}
          min={0}
          max={100}
          step={1}
          onValue={(v) => set('cooldownPercent', v)}
        />
        <small className="muted">
          쿨타임 {BASE_COOLDOWNS.map(seconds).join(' / ')}초 →{' '}
          {BASE_COOLDOWNS.map((c) => seconds(reducedCooldown(c, options))).join(' / ')}초
        </small>
      </fieldset>
    </div>
  );
}

interface NumberFieldProps {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max?: number;
  step: number;
  onValue: (v: number) => void;
}

function NumberField({ label, unit, value, min, max, step, onValue }: NumberFieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="input-unit">
        <input
          type="number"
          defaultValue={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            const v = e.target.valueAsNumber;
            if (Number.isFinite(v) && v >= min && (max === undefined || v <= max)) onValue(v);
          }}
        />
        {unit && <span className="muted">{unit}</span>}
      </span>
    </label>
  );
}
