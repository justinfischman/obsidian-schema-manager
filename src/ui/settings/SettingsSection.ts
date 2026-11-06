import type { SettingsStore } from '../../services/SettingsStore';

/** One headed group of controls on the settings tab. */
export interface SettingsSection {
	render(container: HTMLElement): void;
}

/** What the sections need from the settings store. */
export type SettingsAccess = Pick<SettingsStore, 'get' | 'update'>;
