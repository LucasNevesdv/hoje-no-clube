import { expect, it } from 'vitest';
import { compareFinanceText } from '../../src/modules/finance/domain/obligations.js';
import { compareFinanceUtf8 } from '../../src/modules/finance/domain/daily-due-plan.js';

const oldCodePoints = (a: string,b: string): number => {
  const left = Array.from(a, value => value.codePointAt(0)!);
  const right = Array.from(b, value => value.codePointAt(0)!);
  for (let index=0;index<Math.min(left.length,right.length);index++) {
    if (left[index]! < right[index]!) return -1;
    if (left[index]! > right[index]!) return 1;
  }
  return left.length-right.length;
};
const oldUtf8 = (a: string,b: string): number => {
  const left = new TextEncoder().encode(a), right = new TextEncoder().encode(b);
  for (let index=0;index<Math.min(left.length,right.length);index++) {
    if (left[index]! < right[index]!) return -1;
    if (left[index]! > right[index]!) return 1;
  }
  return left.length-right.length;
};

it('preserves old Unicode and UTF-8 ordering, including prefix and malformed UTF-16 cases', () => {
  const characters = ['a','b','Z','á','ã','é','中','😀','👩','\uD800','\uDC00','-',' '];
  let state = 0x534a2027;
  const next = () => { state = (Math.imul(state,1664525)+1013904223)>>>0; return state; };
  const names = Array.from({length:13000},(_,index) => {
    let name = index % 9 === 0 ? 'Clube ' : '';
    const count = next()%8;
    for (let n=0;n<count;n++) name += characters[next()%characters.length];
    return name;
  });
  for (let index=0;index<names.length;index++) {
    const a=names[index]!, b=names[next()%names.length]!;
    expect(compareFinanceText(a,b)).toBe(oldCodePoints(a,b));
    expect(compareFinanceUtf8(a,b)).toBe(oldUtf8(a,b));
  }
  const textOrder=[...names].sort(compareFinanceText);
  const utf8Order=[...names].sort(compareFinanceUtf8);
  expect(textOrder).toEqual([...names].sort(oldCodePoints));
  expect(utf8Order).toEqual([...names].sort(oldUtf8));
});
