/** `1 key`, `2 keys`: a count with its noun in the right number. */
export const counted = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;
