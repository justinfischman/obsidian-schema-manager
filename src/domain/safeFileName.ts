const ILLEGAL_NAME_CHARS = /[\\/:*?"<>|#^[\]]/g;
// eslint-disable-next-line no-control-regex -- control characters are exactly what this strips
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;
const RESERVED_DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_NAME_LENGTH = 120;

/** Turns a display name into a file name that is safe on every platform. Throws when nothing is left. */
export function sanitizeFileName(name: string): string {
	const trim = (value: string): string => value.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
	let clean = trim(
		name.replace(CONTROL_CHARS, '').replace(ILLEGAL_NAME_CHARS, '-').replace(/\s+/g, ' '),
	);
	clean = trim(clean.slice(0, MAX_NAME_LENGTH));
	if (clean === '') throw new Error('Entity name must not be empty');
	return RESERVED_DEVICE_NAME.test(clean) ? `${clean}-` : clean;
}
