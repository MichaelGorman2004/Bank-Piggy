import { createContext, useContext } from 'react';
import type { Viewer } from '@bank-piggy/contracts';

export const ViewerId = createContext<Viewer['id'] | undefined>(undefined);

/** Orders two household columns without changing the stored member or draft order.
 * @param items Household records in their original order.
 * @param memberId Reads the owner of each record.
 * @returns A display order with the signed-in person first.
 */
export function useViewerFirst<T>(
  items: readonly T[],
  memberId: (item: T) => string,
): readonly T[] {
  const viewer = useContext(ViewerId);
  return viewer && items.length === 2 && memberId(items[1]) === viewer
    ? [...items].reverse()
    : items;
}
