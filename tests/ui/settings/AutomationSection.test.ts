import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, type SchemaManagerSettings } from '../../../src/settings';
import { AutomationSection } from '../../../src/ui/settings/AutomationSection';
import type { SettingsAccess } from '../../../src/ui/settings/SettingsSection';

interface FakeToggle {
	value: boolean;
	disabled: boolean;
	change: ((value: boolean) => unknown) | undefined;
}

const toggles: FakeToggle[] = [];

vi.mock('obsidian', () => {
	class ToggleStub implements FakeToggle {
		value = false;
		disabled = false;
		change: ((value: boolean) => unknown) | undefined;
		setValue(value: boolean): this {
			this.value = value;
			return this;
		}
		setDisabled(disabled: boolean): this {
			this.disabled = disabled;
			return this;
		}
		onChange(callback: (value: boolean) => unknown): this {
			this.change = callback;
			return this;
		}
	}
	class Setting {
		setName(): this {
			return this;
		}
		setDesc(): this {
			return this;
		}
		setHeading(): this {
			return this;
		}
		addToggle(callback: (toggle: ToggleStub) => void): this {
			const toggle = new ToggleStub();
			toggles.push(toggle);
			callback(toggle);
			return this;
		}
	}
	return { Setting };
});

function render(initial: Partial<SchemaManagerSettings> = {}): { current: () => SchemaManagerSettings } {
	toggles.length = 0;
	let state: SchemaManagerSettings = { ...DEFAULT_SETTINGS, ...initial };
	const access: SettingsAccess = {
		get: () => state,
		update: (patch) => {
			state = { ...state, ...patch };
			return Promise.resolve();
		},
	};
	new AutomationSection(access).render({} as HTMLElement);
	return { current: () => state };
}

describe('AutomationSection', () => {
	it('starts with mutations off and the confirm toggle disabled', () => {
		render();
		expect(toggles.map((t) => t.value)).toEqual([false, true]);
		expect(toggles[1]?.disabled).toBe(true);
	});

	it('persists toggles and enables confirm only while mutations are allowed', async () => {
		const store = render();
		await toggles[0]?.change?.(true);
		expect(store.current().allowUriMutations).toBe(true);
		expect(toggles[1]?.disabled).toBe(false);

		await toggles[1]?.change?.(false);
		expect(store.current().confirmUriMutations).toBe(false);

		await toggles[0]?.change?.(false);
		expect(store.current().allowUriMutations).toBe(false);
		expect(toggles[1]?.disabled).toBe(true);
	});
});
