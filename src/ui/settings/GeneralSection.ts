import { Setting } from 'obsidian';
import type { SettingsSection } from './SettingsSection';

export const ENTITY_TYPE_KEY_NOTE =
	'The frontmatter key that marks a note’s entity type is fixed to entityType. Notes and schema files already use it, so changing it would orphan existing notes.';

export class GeneralSection implements SettingsSection {
	constructor(private readonly pluginVersion: string) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('General').setHeading();
		new Setting(container).setName('Version').setDesc(this.pluginVersion);
		new Setting(container).setName('Entity type key').setDesc(ENTITY_TYPE_KEY_NOTE);
	}
}
