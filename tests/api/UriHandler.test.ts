import { beforeEach, describe, expect, it } from 'vitest';
import {
	parseUriRequest,
	UriHandler,
	UriRequestError,
	type AutomationPermissions,
	type UriTargets,
} from '../../src/api/UriHandler';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

class FakeTargets implements UriTargets {
	readonly created: string[] = [];
	readonly opened: string[] = [];
	readonly schemas: string[] = [];
	readonly logged: string[] = [];
	picked: { path: string } | undefined = { path: 'People/Ann.md' };

	async pickEntities(): Promise<{ path: string } | undefined> {
		return this.picked;
	}
	async createEntity(typeId: string, name: string, templatePath?: string): Promise<{ path: string }> {
		this.created.push(templatePath === undefined ? `${typeId}:${name}` : `${typeId}:${name}:${templatePath}`);
		return { path: `${typeId}/${name}.md` };
	}
	async openEntity(typeId: string, name: string): Promise<unknown> {
		this.opened.push(`${typeId}:${name}`);
		return undefined;
	}
	async appendLogLine(
		typeId: string,
		text: string,
		fields: Readonly<Record<string, string>>,
		options: { readonly notePath?: string; readonly date?: string },
	): Promise<string> {
		this.logged.push(JSON.stringify([typeId, text, fields, options]));
		return text;
	}
	async showSchema(typeId: string): Promise<void> {
		this.schemas.push(typeId);
	}
}

describe('parseUriRequest', () => {
	it('parses each action', () => {
		expect(parseUriRequest({ op: 'pick', type: 'person' })).toEqual({
			action: 'pick',
			type: 'person',
			query: '',
		});
		expect(parseUriRequest({ op: 'create', type: 'person', name: 'Ann' })).toEqual({
			action: 'create',
			type: 'person',
			name: 'Ann',
		});
		expect(parseUriRequest({ op: 'open', type: 'person', name: 'Ann' }).action).toBe('open');
		expect(parseUriRequest({ op: 'schema', type: 'person' }).action).toBe('schema');
	});

	it('parses an optional templatePath for create only', () => {
		expect(parseUriRequest({ op: 'create', type: 'person', name: 'Ann', templatePath: ' T/p.md ' })).toEqual({
			action: 'create', type: 'person', name: 'Ann', templatePath: 'T/p.md',
		});
		expect(parseUriRequest({ op: 'create', type: 'person', name: 'Ann', templatePath: ' ' })).toEqual({
			action: 'create', type: 'person', name: 'Ann',
		});
		expect(parseUriRequest({ op: 'open', type: 'person', name: 'Ann', templatePath: 'T/p.md' })).not.toHaveProperty('templatePath');
	});

	it('reads the operation from op because Obsidian overwrites action with the handler name', () => {
		expect(parseUriRequest({ action: 'schema-manager', op: 'schema', type: 'person' })).toEqual({
			action: 'schema',
			type: 'person',
		});
		expect(() => parseUriRequest({ action: 'schema-manager', type: 'person' })).toThrow(/Missing "op"/);
	});

	it('rejects a missing or unknown action and missing parameters', () => {
		expect(() => parseUriRequest({})).toThrow(/Missing "op"/);
		expect(() => parseUriRequest({ op: 'delete', type: 'x' })).toThrow(/Unknown op "delete"/);
		expect(() => parseUriRequest({ op: 'create', type: 'person' })).toThrow(UriRequestError);
		expect(() => parseUriRequest({ op: 'open', name: 'Ann' })).toThrow(/"type"/);
		expect(() => parseUriRequest({ op: 'schema', type: '  ' })).toThrow(/"type"/);
	});
});

describe('parseUriRequest log', () => {
	it('parses reserved params and treats every other param as a field', () => {
		expect(
			parseUriRequest({
				op: 'log', action: 'schema-manager', vault: 'V', type: 'expense', text: 'Lunch', cost: '9',
				people: '[[People/A|A]],[[People/B|B]]', note: 'Daily/2026-01-01.md', date: '2026-01-02',
			}),
		).toEqual({
			action: 'log', type: 'expense', text: 'Lunch', note: 'Daily/2026-01-01.md', date: '2026-01-02',
			fields: { cost: '9', people: '[[People/A|A]],[[People/B|B]]' },
		});
	});

	it('keeps percent-decoded | and ] in values', () => {
		const request = parseUriRequest({ op: 'log', type: 't', text: 'a', url: 'x|y]z' });
		expect(request.action === 'log' && request.fields).toEqual({ url: 'x|y]z' });
	});

	it('needs type and text', () => {
		expect(() => parseUriRequest({ op: 'log', text: 'a' })).toThrow(UriRequestError);
		expect(() => parseUriRequest({ op: 'log', type: 't' })).toThrow('"text"');
	});
});

describe('UriHandler', () => {
	let targets: FakeTargets;
	let notifier: RecordingNotifier;
	let permissions: AutomationPermissions;
	let answer: boolean;
	let prompts: string[];
	let opened: string[];
	let handler: UriHandler;

	beforeEach(() => {
		targets = new FakeTargets();
		notifier = new RecordingNotifier();
		permissions = { allowMutations: true, confirmMutations: true };
		answer = true;
		prompts = [];
		opened = [];
		handler = new UriHandler({
			targets,
			notifier,
			permissions: () => permissions,
			confirm: async (message) => {
				prompts.push(message);
				return answer;
			},
			openFile: async (path) => {
				opened.push(path);
			},
		});
	});

	it('refuses create when mutations are disabled, without asking', async () => {
		permissions = { allowMutations: false, confirmMutations: true };
		await handler.handle({ op: 'create', type: 'person', name: 'Ann' });
		expect(targets.created).toEqual([]);
		expect(prompts).toEqual([]);
		expect(notifier.errors).toHaveLength(1);
		expect(notifier.errors[0]).toMatch(/turned off/);
	});

	it('creates and opens after the user accepts', async () => {
		await handler.handle({ op: 'create', type: 'person', name: 'Ann' });
		expect(prompts).toHaveLength(1);
		expect(prompts[0]).toContain('Ann');
		expect(targets.created).toEqual(['person:Ann']);
		expect(opened).toEqual(['person/Ann.md']);
		expect(notifier.errors).toEqual([]);
	});

	it('does nothing but notify when the user declines', async () => {
		answer = false;
		await handler.handle({ op: 'create', type: 'person', name: 'Ann' });
		expect(targets.created).toEqual([]);
		expect(opened).toEqual([]);
		expect(notifier.infos).toHaveLength(1);
		expect(notifier.errors).toEqual([]);
	});

	it('passes templatePath to create and names it in the prompt', async () => {
		await handler.handle({ op: 'create', type: 'person', name: 'Ann', templatePath: 'T/p.md' });
		expect(targets.created).toEqual(['person:Ann:T/p.md']);
		expect(prompts.join(' ')).toContain('T/p.md');
	});

	it('skips the prompt when confirmation is off', async () => {
		permissions = { allowMutations: true, confirmMutations: false };
		await handler.handle({ op: 'create', type: 'person', name: 'Ann' });
		expect(prompts).toEqual([]);
		expect(targets.created).toEqual(['person:Ann']);
	});

	it('reads permissions on each request', async () => {
		permissions = { allowMutations: false, confirmMutations: false };
		await handler.handle({ op: 'create', type: 'person', name: 'A' });
		permissions = { allowMutations: true, confirmMutations: false };
		await handler.handle({ op: 'create', type: 'person', name: 'B' });
		expect(targets.created).toEqual(['person:B']);
	});

	it('turns target failures and parse errors into notices', async () => {
		permissions = { allowMutations: true, confirmMutations: false };
		targets.createEntity = async () => {
			throw new Error('Unknown entity type "x"');
		};
		await handler.handle({ op: 'create', type: 'x', name: 'A' });
		await handler.handle({ op: 'bogus' });
		expect(notifier.errors).toEqual(['Unknown entity type "x"', expect.stringContaining('Unknown op')]);
	});

	it('runs read-only actions even when mutations are disabled', async () => {
		permissions = { allowMutations: false, confirmMutations: true };
		await handler.handle({ op: 'pick', type: 'person' });
		await handler.handle({ op: 'open', type: 'person', name: 'Ann' });
		await handler.handle({ op: 'schema', type: 'person' });
		expect(opened).toEqual(['People/Ann.md']);
		expect(targets.opened).toEqual(['person:Ann']);
		expect(targets.schemas).toEqual(['person']);
		expect(notifier.errors).toEqual([]);
	});
});
