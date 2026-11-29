/** One field-level explanation for an unresolved hotel destination.
 * When the field already says there is no match, the form adds no second message. */
export function unresolvedDestinationNotice(input: HTMLInputElement | null | undefined): string {
  const status = input?.closest('.hotel-destination')?.querySelector('p[role="status"]')?.textContent?.trim() ?? '';
  if (/^No matching destinations/.test(status) || /could not be loaded/.test(status)) return '';
  if (!input?.value.trim()) return 'Enter a destination, then choose it from the list.';
  return 'Choose a destination from the available suggestions before searching.';
}
