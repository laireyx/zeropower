/*
 * 스킬 아이콘을 maplestory.io (KMS 데이터)에서 받아 src/assets/skill-icons/<코드>.png로 저장한다.
 *
 * 아이콘은 게임 리소스라 저장소에 넣지 않는다 (.gitignore). 개인 사용 용도로만 쓸 것.
 * 실행: pnpm icons (이미 받은 아이콘은 건너뛴다. 전부 다시 받으려면 pnpm icons --force)
 *
 * maplestory.io는 직업 단위 스킬북만 제공한다. 스킬북이 커질 수 있어서(5차 공용 묶음은 수백 MB)
 * JSON으로 파싱하지 않고 필요한 스킬 ID 앞의 "icon" 값만 찾아 꺼낸다.
 */
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { ALL_SKILLS, BUFFS } from '../src/sim/skills.ts';

const REGION = 'KMS';
const VERSION = '389';
const OUT_DIR = new URL('../src/assets/skill-icons/', import.meta.url);

// 공격 스킬과 버프 스킬 (초월자 륀느의 기원은 5차 공용 묶음 40000, 쉐도우 레인은 제로 공용 10000에 있다).
// 다른 딜레이 버전(롤링 커브 (벽))은 원래 스킬 아이콘을 쓴다
const ALL_SOURCES: { code: string; name: string; skillId: number }[] = [
  // 쉐도우 플래시 설치는 BUFFS에도 같은 코드로 있고, 폭파는 설치 아이콘을 쓴다
  ...ALL_SKILLS.filter((s) => !s.variantOf && !s.iconOf && !(s.code in BUFFS)),
  ...Object.values(BUFFS),
];
// 이미 받은 아이콘은 건너뛰어서, 필요한 직업 스킬북만 받는다
const force = process.argv.includes('--force');
const existing = new Set(await readdir(OUT_DIR).catch(() => [] as string[]));
const SOURCES = ALL_SOURCES.filter((s) => force || !existing.has(`${s.code}.png`));
const jobs = [...new Set(SOURCES.map((s) => Math.floor(s.skillId / 10000)))];
const icons = new Map<number, Buffer>();

/**
 * 스킬북 원문에서 id 스킬 객체의 "icon" 값을 찾는다.
 * 스킬 객체는 키 순서상 icon이 id보다 앞에 있고, 처음 나오는 "id": <id>가 스킬 객체의 것이다.
 */
function findIcon(book: Buffer, id: number): Buffer | undefined {
  const at = Math.max(book.indexOf(`"id": ${id},`), book.indexOf(`"id":${id},`));
  if (at < 0) return undefined;
  const key = book.lastIndexOf('"icon":', at);
  if (key < 0) return undefined;
  const open = book.indexOf('"', key + '"icon":'.length);
  const close = book.indexOf('"', open + 1);
  // base64의 +가 +로 이스케이프되어 있으므로 JSON 문자열로 읽는다
  const base64 = JSON.parse(book.subarray(open, close + 1).toString('ascii')) as string;
  return Buffer.from(base64, 'base64');
}

for (const job of jobs) {
  const url = `https://maplestory.io/api/${REGION}/${VERSION}/job/${job}/skillbook`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const book = Buffer.from(await res.arrayBuffer());
  for (const skill of SOURCES) {
    const id = skill.skillId;
    if (Math.floor(id / 10000) !== job || icons.has(id)) continue;
    const icon = findIcon(book, id);
    if (icon) icons.set(id, icon);
  }
}

await mkdir(OUT_DIR, { recursive: true });
const missing: string[] = [];
for (const skill of SOURCES) {
  const icon = icons.get(skill.skillId);
  if (!icon) {
    missing.push(`${skill.code} ${skill.name} (${skill.skillId})`);
    continue;
  }
  await writeFile(new URL(`${skill.code}.png`, OUT_DIR), icon);
}

console.log(
  `saved ${SOURCES.length - missing.length} icons from ${REGION} ${VERSION}` +
    ` (${ALL_SOURCES.length - SOURCES.length} already present)`,
);
if (missing.length > 0) {
  console.error(`missing:\n  ${missing.join('\n  ')}`);
  process.exitCode = 1;
}
