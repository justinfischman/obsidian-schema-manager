import { Setting } from 'obsidian';
import type { SettingsSection } from './SettingsSection';

export interface LogTypeRow {
	readonly id: string;
	readonly name: string;
	readonly isTask: boolean;
	readonly fieldCount: number;
}

/** What the log types section shows and can do. Each action resolves when its flow has ended. */
export interface LogTypesSource {
	rows(): readonly LogTypeRow[];
	create(): Promise<void>;
	edit(id: string): Promise<void>;
	remove(id: string): Promise<void>;
	/** Copies the ready Dataview queries of the type to the clipboard. */
	copyQuery(id: string): Promise<void>;
}

export function describeLogTypeRow(row: LogTypeRow): string {
	const fields = `${row.fieldCount} ${row.fieldCount === 1 ? 'field' : 'fields'}`;
	return `${row.isTask ? 'Task' : 'Bullet'} line, ${fields}.`;
}

export const LOG_TYPES_HELP =
	'Log types describe lines you add to notes, such as an expense or a workout. Changes apply to new lines only. Lines already written are not migrated and there is no backup.';

export class LogTypesSection implements SettingsSection {
	constructor(private readonly source: LogTypesSource) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Log types').setHeading();
		new Setting(container)
			.setDesc(LOG_TYPES_HELP)
			.addButton((button) =>
				button
					.setButtonText('Add log type')
					.setCta()
					.onClick(async () => {
						await this.source.create();
						this.renderRows(list);
					}),
			);
		const list = container.createDiv();
		this.renderRows(list);
	}

	private renderRows(list: HTMLElement): void {
		list.empty();
		const rows = this.source.rows();
		if (rows.length === 0) {
			new Setting(list).setDesc('None yet. Use the button above.');
			return;
		}
		for (const row of rows) {
			new Setting(list)
				.setName(row.name)
				.setDesc(describeLogTypeRow(row))
				.addButton((button) =>
					button.setButtonText('Edit').onClick(async () => {
						await this.source.edit(row.id);
						this.renderRows(list);
					}),
				)
				.addButton((button) =>
					button.setButtonText('Copy query').onClick(async () => {
						await this.source.copyQuery(row.id);
					}),
				)
				.addButton((button) =>
					button
						.setButtonText('Delete')
						.setWarning()
						.onClick(async () => {
							await this.source.remove(row.id);
							this.renderRows(list);
						}),
				);
		}
	}
}
