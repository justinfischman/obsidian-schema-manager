import type { HiddenFileStore } from '../../ports/HiddenFileStore';

export const BASES_RECORD_PATH = '.schema-manager/bases.json';
export const BASES_FORMAT_VERSION = 1;

/** Hash of each generated base file as last written by the plugin. Unreadable or newer records are never modified. */
export class BaseHashStore {
	constructor(private readonly files: HiddenFileStore) {}

	/** Stored hash for `path`, or undefined when none is recorded or the record is unusable. */
	async get(path: string): Promise<string | undefined> {
		const record = await this.load();
		return record.usable ? record.hashes[path] : undefined;
	}

	/** Records the hash. Returns false, writing nothing, when the existing record is corrupt or newer. */
	async set(path: string, hash: string): Promise<boolean> {
		const record = await this.load();
		if (!record.usable) return false;
		const hashes = { ...record.hashes, [path]: hash };
		const sorted = Object.fromEntries(Object.entries(hashes).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
		await this.files.write(BASES_RECORD_PATH, `${JSON.stringify({ formatVersion: BASES_FORMAT_VERSION, hashes: sorted }, null, '\t')}\n`);
		return true;
	}

	private async load(): Promise<{ usable: boolean; hashes: Record<string, string> }> {
		if (!(await this.files.exists(BASES_RECORD_PATH))) return { usable: true, hashes: {} };
		let parsed: unknown;
		try {
			parsed = JSON.parse(await this.files.read(BASES_RECORD_PATH));
		} catch {
			return { usable: false, hashes: {} };
		}
		if (typeof parsed !== 'object' || parsed === null) return { usable: false, hashes: {} };
		const { formatVersion, hashes } = parsed as { formatVersion?: unknown; hashes?: unknown };
		if (formatVersion !== BASES_FORMAT_VERSION) return { usable: false, hashes: {} };
		if (typeof hashes !== 'object' || hashes === null || Array.isArray(hashes)) return { usable: false, hashes: {} };
		const clean: Record<string, string> = {};
		for (const [key, value] of Object.entries(hashes)) {
			if (typeof value !== 'string') return { usable: false, hashes: {} };
			clean[key] = value;
		}
		return { usable: true, hashes: clean };
	}
}
