/**
 * Index of the last `trigger` in `text` that starts the text or follows a character that is not a
 * letter or digit, so `a@@b` has none. Shared by the entity and the log trigger.
 */
export function triggerStart(text: string, trigger: string): number | undefined {
	let index = text.lastIndexOf(trigger);
	while (index >= 0) {
		const before = index === 0 ? '' : (text[index - 1] ?? '');
		if (before === '' || !/[\p{L}\p{N}]/u.test(before)) return index;
		if (index === 0) break;
		index = text.lastIndexOf(trigger, index - 1);
	}
	return undefined;
}
