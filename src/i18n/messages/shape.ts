import type { pt } from "./pt";

type DeepStringify<T> = T extends string ? string : { [K in keyof T]: DeepStringify<T[K]> };

export type Messages = DeepStringify<typeof pt>;
