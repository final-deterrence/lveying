export const MAX_DANMAKU_LENGTH_UNITS = 40;

function isCjkWideCharacter(character: string): boolean {
  const codePoint = character.codePointAt(0) ?? 0;
  return (codePoint >= 0x3400 && codePoint <= 0x9fff)
    || (codePoint >= 0xf900 && codePoint <= 0xfaff)
    || (codePoint >= 0x20000 && codePoint <= 0x2fa1f)
    || (codePoint >= 0x1100 && codePoint <= 0x11ff)
    || (codePoint >= 0x2e80 && codePoint <= 0xa4cf)
    || (codePoint >= 0xa960 && codePoint <= 0xa97f)
    || (codePoint >= 0xac00 && codePoint <= 0xd7ff)
    || (codePoint >= 0x3000 && codePoint <= 0x303f)
    || (codePoint >= 0xff01 && codePoint <= 0xff60);
}

/** Count wide CJK characters and full-width forms as two units; other Unicode code points count as one. */
export function getDanmakuLengthUnits(content: string): number {
  return Array.from(content).reduce(
    (length, character) => length + (isCjkWideCharacter(character) ? 2 : 1),
    0,
  );
}

export function isDanmakuLengthValid(content: string): boolean {
  return getDanmakuLengthUnits(content) <= MAX_DANMAKU_LENGTH_UNITS;
}
