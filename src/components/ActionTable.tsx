import { CHARACTER_NAME } from '../sim/skills.ts';
import type { SimResult } from '../sim/types.ts';
import { actionName, actionNotes, fmtDamage, fmtInt, noteContext, ROLE_NAME } from './describe.ts';

export function ActionTable({ result }: { result: SimResult }) {
  const ctx = noteContext(result);

  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">시작</th>
            <th scope="col">종료</th>
            <th scope="col">길이</th>
            <th scope="col">역할</th>
            <th scope="col">스킬</th>
            <th scope="col">피해량</th>
            <th scope="col">비고</th>
          </tr>
        </thead>
        <tbody>
          {result.actions.map((a) => (
            <tr key={a.id} className={`row-${a.role}`}>
              <td>{fmtInt(a.start)}</td>
              <td>{fmtInt(a.end)}</td>
              <td>{fmtInt(a.end - a.start)}</td>
              <td className="text">
                {CHARACTER_NAME[a.character]} {ROLE_NAME[a.role]}
              </td>
              <td className="text">{actionName(a)}</td>
              <td>{a.role === 'wait' ? '' : `${fmtDamage(a.damage)}%`}</td>
              <td className="text notes">{actionNotes(a, ctx).join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
