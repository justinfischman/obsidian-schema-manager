import { describe, expect, it } from 'vitest';
import type { FrontmatterValue } from '../../../src/domain/PropertyDefinition';
import { LogFieldCodec } from '../../../src/domain/logs/LogFieldCodec';
import { LogLineFormatter } from '../../../src/domain/logs/LogLineFormatter';
import { LogLineParser } from '../../../src/domain/logs/LogLineParser';
import { LogLineValidator } from '../../../src/domain/logs/LogLineValidator';
import type { LogType } from '../../../src/domain/logs/LogType';
import type { LogValues } from '../../../src/domain/logs/LogValues';
import { expenseType, notesType, registry } from './fixtures';

const ALPHABET = ['a', 'Z', ' ', ' ', '[', ']', '|', ':', ':', ',', '\\', '"', "'", '#', '-', 'é', '日', '😀', '\n', '\r\n', '1'];

/** Small deterministic generator (mulberry32) so failures reproduce. */
function generator(seed: number): () => number {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function randomText(next: () => number, max: number): string {
	const length = Math.floor(next() * max);
	let out = '';
	for (let i = 0; i < length; i++) out += ALPHABET[Math.floor(next() * ALPHABET.length)] ?? '';
	return out;
}

function check(type: LogType, description: string, values: LogValues): void {
	const result = new LogLineFormatter(registry).format(type, { description, values });
	if (!result.ok) {
		// Only the description may be unrepresentable (empty, or looking like a field or checkbox).
		expect(result.errors.map((e) => e.key)).toEqual(['description']);
		return;
	}
	const parsed = new LogLineParser().parse(result.line);
	expect(parsed.description).toBe(description.replace(/[\r\n]+/g, ' ').trim());
	const validation = new LogLineValidator(registry).validate(parsed, type);
	expect(validation.issues).toEqual([]);
	for (const definition of type.schema.properties) {
		const expected = new LogFieldCodec(definition, registry).coerce(values[definition.key]);
		expect(expected.ok).toBe(true);
		// An unchecked checkbox is omitted from the line, so it reads back as absent.
		const coerced: FrontmatterValue = expected.ok ? expected.value : null;
		const want: FrontmatterValue = coerced === false ? null : coerced;
		const got = validation.values[definition.key];
		expect(got).toEqual(Array.isArray(want) ? want : want === '' ? null : want);
	}
}

describe('parse(format(x)) equals x', () => {
	it('holds for generated text and list cases', () => {
		const next = generator(20240501);
		const type = notesType();
		for (let i = 0; i < 400; i++) {
			const items = Array.from({ length: Math.floor(next() * 4) }, () => randomText(next, 8));
			check(type, randomText(next, 40), { text: randomText(next, 30), items });
		}
	});

	it('holds for generated expense cases', () => {
		const next = generator(7);
		const type = expenseType();
		for (let i = 0; i < 200; i++) {
			const links = Array.from({ length: Math.floor(next() * 3) }, (_v, n) => `[[People/P${n}|P${Math.floor(next() * 9)}]]`);
			check(type, `x${randomText(next, 30)}`, {
				cost: Math.round(next() * 100000) / 100,
				people: links,
				paid: next() > 0.5,
				labels: next() > 0.5 ? ['a', 'c,d'] : [],
			});
		}
	});
});
