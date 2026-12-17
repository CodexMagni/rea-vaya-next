/** Joins class names, skipping empty values. Used by the mapcn components too. */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ');
}
