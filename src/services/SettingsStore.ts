import { loadSettings, type SchemaManagerSettings } from '../settings';

export type SettingsPatch = Partial<SchemaManagerSettings> | ((current: SchemaManagerSettings) => Partial<SchemaManagerSettings>);

/**
 * Holds the current settings. Every change is validated through `loadSettings`
 * and written out before it becomes visible, so memory and disk never disagree.
 */
export class SettingsStore {
	private current: SchemaManagerSettings;
	private queue: Promise<void> = Promise.resolve();
	private readonly listeners = new Set<(settings: SchemaManagerSettings) => void>();

	constructor(
		raw: unknown,
		private readonly persist: (settings: SchemaManagerSettings) => Promise<void>,
	) {
		this.current = loadSettings(raw);
	}

	get(): SchemaManagerSettings {
		return this.current;
	}

	/**
	 * Applies `patch` on top of the latest saved state. Calls run one at a time, in order.
	 * A function receives the state as it is when the call runs, so it cannot overwrite a queued change.
	 */
	update(patch: SettingsPatch): Promise<void> {
		const run = this.queue.then(() => this.apply(typeof patch === 'function' ? patch(this.current) : patch));
		this.queue = run.catch(() => undefined);
		return run;
	}

	private async apply(patch: Partial<SchemaManagerSettings>): Promise<void> {
		const next = loadSettings({ ...this.current, ...patch });
		await this.persist(next);
		this.current = next;
		for (const listener of [...this.listeners]) listener(next);
	}

	/** Calls `listener` after each saved change. Returns the function that stops it. */
	subscribe(listener: (settings: SchemaManagerSettings) => void): () => void {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	}
}
