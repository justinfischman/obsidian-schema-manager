import { describe, expect, it } from 'vitest';
import { PluginDetector, TEMPLATER_ID, TEMPLATER_INSTALL_URL } from '../../src/adapters/PluginDetector';
import { TemplaterEngine } from '../../src/adapters/TemplaterEngine';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import type { TemplateEngine } from '../../src/ports/TemplateEngine';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

const type = new EntityType({ id: 'p', name: 'P', folder: 'P', schema: new Schema(1, []), templatePath: 'T/p.md' });
const typeNoTemplate = new EntityType({ id: 'q', name: 'Q', folder: 'Q', schema: new Schema(1, []) });
const templateFile = { path: 'T/p.md' };

class Host {
	enabledPlugins = new Set<string>();
	plugins: Record<string, unknown> = {};
	install(plugin: unknown): void {
		this.enabledPlugins.add(TEMPLATER_ID);
		this.plugins[TEMPLATER_ID] = plugin;
	}
}

const fallback: TemplateEngine = { render: async (_t, name, tpl) => tpl.split('{{title}}').join(name) };

function setup(resolve: (p: string) => unknown = () => templateFile) {
	const host = new Host();
	const notifier = new RecordingNotifier();
	const detector = new PluginDetector({ plugins: host });
	const engine = new TemplaterEngine(detector, resolve, fallback, notifier, 7);
	return { host, notifier, engine };
}

function templater(overrides: Record<string, unknown> = {}) {
	const calls: unknown[][] = [];
	const api = {
		create_running_config(...args: unknown[]) {
			calls.push(['config', ...args]);
			return { cfg: true };
		},
		async parse_template(...args: unknown[]) {
			calls.push(['parse', ...args]);
			return 'rendered';
		},
		...overrides,
	};
	return { calls, plugin: { templater: api } };
}

describe('TemplaterEngine', () => {
	it('renders through Templater when present', async () => {
		const { host, engine, notifier } = setup();
		const t = templater();
		host.install(t.plugin);
		expect(await engine.render(type, 'A', '<% tp.x %>')).toBe('rendered');
		expect(t.calls).toEqual([
			['config', templateFile, templateFile, 7],
			['parse', { cfg: true }, '<% tp.x %>'],
		]);
		expect(notifier.infos).toEqual([]);
	});

	it('falls back with an install link when Templater is absent', async () => {
		const { engine, notifier } = setup();
		expect(await engine.render(type, 'A', 't')).toBe('t');
		expect(notifier.infos).toHaveLength(1);
		expect(notifier.infos[0]).toContain(TEMPLATER_INSTALL_URL);
	});

	it('says Templater is loading when it is listed enabled but has no instance', async () => {
		const { host, engine, notifier } = setup();
		host.enabledPlugins.add(TEMPLATER_ID);
		await engine.render(type, 'A', 't');
		expect(notifier.infos).toHaveLength(1);
		expect(notifier.infos[0]).toContain('still loading');
		expect(notifier.infos[0]).not.toContain('obsidian://');
	});

	it('uses the plain unrendered notice when Templater is broken', async () => {
		const { host, engine, notifier } = setup();
		host.install(templater({ parse_template: undefined }).plugin);
		await engine.render(type, 'A', 't');
		expect(notifier.infos).toEqual(['Templater tags were left unrendered.']);
	});

	it('renders built-in tokens before Templater, leaving <% %> for it', async () => {
		const { host, engine } = setup();
		const t = templater();
		host.install(t.plugin);
		await engine.render(type, 'A', '{{title}} <% tp.file.title %>');
		expect(t.calls[1]).toEqual(['parse', { cfg: true }, 'A <% tp.file.title %>']);
	});

	it('keeps the built-in result when Templater throws', async () => {
		const { host, engine } = setup();
		host.install(templater({ parse_template: async () => Promise.reject(new Error('x')) }).plugin);
		expect(await engine.render(type, 'A', '{{title}}')).toBe('A');
	});

	it('does not reject when the notifier throws', async () => {
		const host = new Host();
		const notifier = { info: () => { throw new Error('ui'); }, error: () => undefined };
		const engine = new TemplaterEngine(new PluginDetector({ plugins: host }), () => templateFile, fallback, notifier);
		expect(await engine.render(type, 'A', '{{title}}')).toBe('A');
	});

	it.each([
		['create_running_config missing', { create_running_config: 'nope' }],
		['parse_template missing', { parse_template: undefined }],
		['parse_template throws', { parse_template: async () => Promise.reject(new Error('x')) }],
		['create_running_config throws', { create_running_config: () => { throw new Error('x'); } }],
		['non-string result', { parse_template: async () => 5 }],
	])('falls back when %s', async (_label, overrides) => {
		const { host, engine, notifier } = setup();
		host.install(templater(overrides).plugin);
		expect(await engine.render(type, 'A', 't')).toBe('t');
		expect(notifier.infos).toHaveLength(1);
	});

	it('falls back when the templater member or template file is missing', async () => {
		const noApi = setup();
		noApi.host.install({});
		expect(await noApi.engine.render(type, 'A', 't')).toBe('t');
		const noFile = setup(() => undefined);
		noFile.host.install(templater().plugin);
		expect(await noFile.engine.render(type, 'A', 't')).toBe('t');
		const noPath = setup();
		noPath.host.install(templater().plugin);
		expect(await noPath.engine.render(typeNoTemplate, 'A', 't')).toBe('t');
	});

	it('shows the notice once per session', async () => {
		const { engine, notifier } = setup();
		await engine.render(type, 'A', 't');
		await engine.render(type, 'B', 't');
		expect(notifier.infos).toHaveLength(1);
	});

	it('re-detects Templater when it is enabled later', async () => {
		const { host, engine } = setup();
		expect(await engine.render(type, 'A', 't')).toBe('t');
		host.install(templater().plugin);
		expect(await engine.render(type, 'A', 't')).toBe('rendered');
	});
});
