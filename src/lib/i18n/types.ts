import type { en } from './en.ts';

/** Same shape as the English dictionary, with every string literal widened to `string`. */
type Widen<T> = T extends string ? string : { readonly [K in keyof T]: Widen<T[K]> };

export type Dict = Widen<typeof en>;
