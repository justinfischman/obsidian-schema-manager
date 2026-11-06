import { loadSettings, type SchemaManagerSettings } from '../settings';

/**
 * Holds the current settings. Every change is validated through `loadSettings`
 * and written out before it becomes visible, so memory and disk never disagree.
 */
export class SettingsStore {
	private current: SchemaManagerSettings;

	constructor(
		raw: unknown,
		private readonly persist: (settings: SchemaManagerSettings) => Promise<void>,
	) {
		this.current = loadSettings(raw);
	}

	get(): SchemaManagerSettings {
		return this.current;
	}

	async update(patch: Partial<SchemaManagerSettings>): Promise<void> {
		const next = loadSettings({ ...this.current, ...patch });
		await this.persist(next);
		this.current = next;
	}
}
