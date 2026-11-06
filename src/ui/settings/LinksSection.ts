import { Setting } from 'obsidian';
import type { LinkStyle } from '../../settings';
import type { SettingsAccess, SettingsSection } from './SettingsSection';

const STYLES: Readonly<Record<LinkStyle, string>> = {
	wikilink: 'Wikilink, [[Note]]',
	alias: 'Wikilink with the entity name, [[Note|Name]]',
	path: 'Full path, [[Folder/Note]]',
};

export class LinksSection implements SettingsSection {
	constructor(private readonly settings: SettingsAccess) {}

	render(container: HTMLElement): void {
		new Setting(container).setName('Picker and links').setHeading();
		new Setting(container)
			.setName('Inserted link style')
			.setDesc('How the insert entity link command writes links.')
			.addDropdown((dropdown) =>
				dropdown
					.addOptions(STYLES)
					.setValue(this.settings.get().linkStyle)
					.onChange((value) => this.settings.update({ linkStyle: value as LinkStyle })),
			);
	}
}
