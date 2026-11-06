export const TEMPLATER_ID = 'templater-obsidian';
export const TEMPLATER_INSTALL_URL = 'obsidian://show-plugin?id=templater-obsidian';

/**
 * Looks up other community plugins through Obsidian's undocumented `app.plugins`
 * internals. Every access is guarded, so a malformed or changed host reads as
 * "plugin absent" instead of throwing.
 */
export class PluginDetector {
	constructor(private readonly host: unknown) {}

	isEnabled(id: string): boolean {
		return this.get(id) !== undefined;
	}

	/** True when Obsidian lists the plugin as enabled, even if its instance has not loaded yet. */
	isListedEnabled(id: string): boolean {
		try {
			const enabled = asRecord(asRecord(this.host)?.plugins)?.enabledPlugins;
			return enabled instanceof Set && enabled.has(id);
		} catch {
			return false;
		}
	}

	/** The plugin instance when it is enabled and loaded, otherwise undefined. */
	get<T = unknown>(id: string): T | undefined {
		try {
			return this.lookup<T>(id);
		} catch {
			return undefined;
		}
	}

	private lookup<T>(id: string): T | undefined {
		const plugins = asRecord(asRecord(this.host)?.plugins);
		const enabled = plugins?.enabledPlugins;
		if (!(enabled instanceof Set) || !enabled.has(id)) return undefined;
		const instances = asRecord(plugins?.plugins);
		if (instances === undefined || !Object.prototype.hasOwnProperty.call(instances, id)) return undefined;
		const instance: unknown = instances[id];
		if (instance === undefined || instance === null) return undefined;
		return instance as T;
	}
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
	return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
}
