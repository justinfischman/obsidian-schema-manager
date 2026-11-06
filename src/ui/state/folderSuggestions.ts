const MAX_SUGGESTIONS = 20;

/** Folder paths that match the typed text, best first. Hidden folders (starting with a dot) are left out. */
export function filterFolders(paths: readonly string[], query: string, limit = MAX_SUGGESTIONS): string[] {
	const needle = query.trim().toLowerCase();
	const visible = paths.filter((path) => path !== '/' && path !== '' && !path.split('/').some((part) => part.startsWith('.')));
	const matches = visible.filter((path) => path.toLowerCase().includes(needle));
	const prefixed = matches.filter((path) => path.toLowerCase().startsWith(needle));
	const rest = matches.filter((path) => !path.toLowerCase().startsWith(needle));
	return [...prefixed.sort(), ...rest.sort()].slice(0, limit);
}
