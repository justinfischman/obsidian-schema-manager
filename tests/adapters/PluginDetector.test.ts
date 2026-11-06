import { describe, expect, it } from 'vitest';
import { PluginDetector, TEMPLATER_ID, TEMPLATER_INSTALL_URL } from '../../src/adapters/PluginDetector';

function host(enabled: unknown, plugins: unknown): unknown {
	return { plugins: { enabledPlugins: enabled, plugins } };
}

describe('PluginDetector', () => {
	it('exposes the Templater constants', () => {
		expect(TEMPLATER_ID).toBe('templater-obsidian');
		expect(TEMPLATER_INSTALL_URL).toBe('obsidian://show-plugin?id=templater-obsidian');
	});

	it('finds an enabled, loaded plugin', () => {
		const instance = { name: 'x' };
		const detector = new PluginDetector(host(new Set([TEMPLATER_ID]), { [TEMPLATER_ID]: instance }));
		expect(detector.isEnabled(TEMPLATER_ID)).toBe(true);
		expect(detector.get(TEMPLATER_ID)).toBe(instance);
	});

	it('treats installed but disabled or not yet loaded plugins as absent', () => {
		expect(new PluginDetector(host(new Set(), { a: {} })).isEnabled('a')).toBe(false);
		expect(new PluginDetector(host(new Set(['a']), {})).isEnabled('a')).toBe(false);
		expect(new PluginDetector(host(new Set(['a']), { a: null })).get('a')).toBeUndefined();
	});

	it.each([
		['undefined', undefined],
		['null', null],
		['a string', 'app'],
		['no plugins', {}],
		['plugins is a number', { plugins: 3 }],
		['enabledPlugins is an array', host(['a'], { a: {} })],
		['enabledPlugins missing', host(undefined, { a: {} })],
		['plugins map is null', host(new Set(['a']), null)],
		['plugin map inherits the id', host(new Set(['toString']), {})],
	])('never throws on a malformed host: %s', (_label, value) => {
		const detector = new PluginDetector(value);
		expect(() => detector.isEnabled('a')).not.toThrow();
		expect(detector.isEnabled('a')).toBe(false);
		expect(detector.get('a')).toBeUndefined();
		expect(detector.get('toString')).toBeUndefined();
	});

	it('does not throw when a property getter throws', () => {
		const hostile = {
			get plugins(): unknown {
				throw new Error('boom');
			},
		};
		expect(new PluginDetector(hostile).isEnabled('a')).toBe(false);
	});
});
