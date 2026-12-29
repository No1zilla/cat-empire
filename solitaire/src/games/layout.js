/**
 * Card size and column positions for a board with `count` columns.
 * `tall` = how many card widths of height the game needs; it shrinks cards on short, wide screens.
 */
export function columns(width, count, height = Infinity, tall = 0) {
  const gap = Math.max(2, Math.round(Math.min(width, 640) * (count > 7 ? 0.006 : 0.012)));
  const cw = Math.min(96, (width - gap * (count + 1)) / count, tall ? height / tall : Infinity);
  const ch = cw * 1.45;
  const left = (width - (count * cw + (count - 1) * gap)) / 2;
  return { cw, ch, gap, x: (i) => left + i * (cw + gap) };
}

/** Vertical offsets for a fanned column, squeezed when it would run off the board. */
export function fit(downs, ups, ch, room) {
  let down = ch * 0.2;
  let up = ch * 0.42;
  const need = downs * down + Math.max(0, ups - 1) * up + ch;
  if (need > room) {
    const k = Math.max(0.12, (room - ch) / (need - ch));
    down *= k;
    up *= k;
  }
  return { down, up };
}
