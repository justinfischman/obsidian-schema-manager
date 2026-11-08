import type { SettingsPatch } from '../services/SettingsStore';
import type { CommandContext } from './CommandContext';

/**
 * Drops opted-in type ids whose type no longer exists, so a type created later with the same id
 * does not get a command the user never asked for.
 */
export class TypeCommandPruner {
	constructor(
		private readonly context: CommandContext,
		private readonly updateSettings: (patch: SettingsPatch) => Promise<void>,
	) {}

	/** Saves the pruned list when any id is stale. Failures are reported, not thrown. */
	prune(): void {
		const gone = new Set(this.context.settings().typeCommandIds.filter((id) => this.context.schemas.get(id) === undefined));
		if (gone.size === 0) return;
		// The ids are fixed now, so a type re-created before the save runs still loses its opt-in.
		void this.updateSettings((current) => ({ typeCommandIds: current.typeCommandIds.filter((id) => !gone.has(id)) })).catch((error: unknown) => {
			this.context.notifier.error(error instanceof Error ? error.message : String(error));
		});
	}
}
