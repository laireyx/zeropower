import { BUFFS, SKILLS, type BuffCode } from '../sim/skills.ts';
import type { SkillCode } from '../sim/types.ts';

// pnpm icons로 받은 아이콘. 없으면 짧은 이름으로 대신한다
const ICON_URLS = import.meta.glob<string>('../assets/skill-icons/*.png', {
  eager: true,
  import: 'default',
});

interface Props {
  code: SkillCode | BuffCode;
  size?: number;
  /** 아이콘 오른쪽 아래에 겹쳐 쓸 표시. 없으면 다른 딜레이 버전의 표시 (벽) */
  badge?: string;
}

/** 다른 딜레이 버전(롤링 커브 (벽))과 쉐도우 플래시 폭파는 원래 스킬 아이콘에 (벽)·(폭)을 겹쳐 쓴다 */
export function SkillIcon({ code, size = 32, badge }: Props) {
  const skill = code in BUFFS ? undefined : SKILLS[code as SkillCode];
  const icon = <BaseIcon code={skill?.iconOf ?? skill?.variantOf ?? code} size={size} alt={skill?.name} />;
  const label = badge ?? skill?.variantLabel;
  if (!label) return icon;
  return (
    <span className="icon-variant" style={{ width: size, height: size }}>
      {icon}
      <b className="icon-variant-label" style={{ fontSize: Math.max(7, Math.round(size * 0.3)) }}>
        ({label})
      </b>
    </span>
  );
}

function BaseIcon({ code, size, alt }: { code: SkillCode | BuffCode; size: number; alt?: string }) {
  const url = ICON_URLS[`../assets/skill-icons/${code}.png`];
  const def = code in BUFFS ? BUFFS[code as BuffCode] : SKILLS[code as SkillCode];
  return url ? (
    <img className="skill-icon" src={url} width={size} height={size} alt={alt ?? def.name} draggable={false} />
  ) : (
    <span className="icon-fallback" style={{ width: size, height: size, fontSize: Math.max(9, size / 3) }}>
      {def.short}
    </span>
  );
}
