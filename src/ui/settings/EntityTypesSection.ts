import { Setting } from 'obsidian';
import type { SettingsSection } from './SettingsSection';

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

export function describeRow(row: EntityTypeRow): string {
	return `Folder ${row.folder}, ${row.propertyCount} ${row.propertyCount === 1 ? 'property' : 'properties'}.`;
}

export class EntityTypesSection implements SettingsSection {
	constructor(private readonly source: EntityTypesSource) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Entity types').setHeading();
		const list = container.createDiv();
		this.renderRows(list);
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
				.addButton((button) =>
					button.setButtonText('Edit').onClick(async () => {
						await this.source.edit(row.id);
						this.renderRows(list);
					}),
				);
		}
	}
}
