import { Setting } from 'obsidian';
import { entitiesRootProblem } from '../../services/safePaths';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

export interface EntityTypeRow {
	readonly id: string;
	readonly name: string;
	readonly folder: string;
	readonly propertyCount: number;
}

/** What the entity types section shows and can do. */
export interface EntityTypesSource {
	rows(): readonly EntityTypeRow[];
	/** Opens the schema editor for one type and resolves when the edit flow has ended. */
	edit(id: string): Promise<void>;
}

export const ENTITIES_ROOT_HELP =
	'Vault folder that contains every entity type folder. Leave blank to use the vault root. Changing it does not move existing notes or regenerate templates and bases.';

export function describeRow(row: EntityTypeRow): string {
	return `Folder ${row.folder}, ${row.propertyCount} ${row.propertyCount === 1 ? 'property' : 'properties'}. Use the toggle to add a Create command for this type.`;
}

/** The opted-in type ids with `id` added or removed. */
export function withCommand(ids: readonly string[], id: string, enabled: boolean): readonly string[] {
	const others = ids.filter((existing) => existing !== id);
	return enabled ? [...others, id] : others;
}

export class EntityTypesSection implements SettingsSection {
	constructor(
		private readonly source: EntityTypesSource,
		private readonly settings: SettingsAccess,
	) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Entity types').setHeading();
		let list: HTMLElement | undefined;
		this.renderRoot(container, () => {
			if (list) this.renderRows(list);
		});
		list = container.createDiv();
		this.renderRows(list);
	}

	private renderRoot(container: HTMLElement, onSaved: () => void): void {
		const setting = new Setting(container).setName('Entities folder').setDesc(ENTITIES_ROOT_HELP);
		const reason = setting.descEl.createDiv({ cls: 'mod-warning' });
		setting.addText((text) =>
			text
				.setPlaceholder('Vault root')
				.setValue(this.settings.get().entitiesRoot)
				.onChange(async (value) => {
					const problem = entitiesRootProblem(value);
					reason.setText(problem === null ? '' : `Not saved. ${problem}`);
					if (problem !== null) return;
					await this.settings.update({ entitiesRoot: value });
					onSaved();
				}),
		);
	}

	private renderRows(list: HTMLElement): void {
		list.empty();
		const rows = this.source.rows();
		if (rows.length === 0) {
			new Setting(list).setDesc('None yet. Add one from the command palette.');
			return;
		}
		for (const row of rows) {
			new Setting(list)
				.setName(row.name)
				.setDesc(describeRow(row))
				.addToggle((toggle) =>
					toggle
						.setTooltip('Add a create command')
						.setValue(this.settings.get().typeCommandIds.includes(row.id))
						.onChange((value) => this.settings.update({ typeCommandIds: withCommand(this.settings.get().typeCommandIds, row.id, value) })),
				)
				.addButton((button) =>
					button.setButtonText('Edit').onClick(async () => {
						await this.source.edit(row.id);
						this.renderRows(list);
					}),
				);
		}
	}
}
