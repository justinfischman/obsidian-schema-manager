import { describe, expect, it, vi } from 'vitest';
import { SettingsDefinitions, type SettingsSectionEntry } from '../../../src/ui/settings/SettingsDefinitions';

describe('SettingsDefinitions', () => {
	const render = vi.fn();
	const entries: SettingsSectionEntry[] = [
		{ title: 'Alpha', keywords: ['One', 'Two'], section: { render } },
		{ title: 'Beta', keywords: [], section: { render } },
	];

	it('builds one searchable definition per section, in order', () => {
		const items = new SettingsDefinitions(() => entries).build();
		expect(items.map((item) => ('name' in item ? item.name : ''))).toEqual(['Alpha', 'Beta']);
		expect(items[0]).toMatchObject({ aliases: ['One', 'Two'] });
	});

	it('renders every section for the legacy page', () => {
		render.mockClear();
		const container = {} as HTMLElement;
		new SettingsDefinitions(() => entries).renderAll(container);
		expect(render).toHaveBeenCalledTimes(2);
		expect(render).toHaveBeenCalledWith(container);
	});
});
