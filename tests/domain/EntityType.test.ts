import { describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';

function make(folder: string): EntityType {
	return new EntityType({ id: 'person', name: 'Person', folder, schema: new Schema(1, []) });
}

describe('EntityType.folderFor', () => {
	it('returns the plain folder when there is no placeholder', () => {
		expect(make('People').folderFor('Ada')).toBe('People');
	});

	it('substitutes the placeholder with the sanitised, trimmed name', () => {
		expect(make('People/{name}').folderFor('  Ada: "L"/B?  ')).toBe('People/Ada- -L--B-');
	});

	it('throws on empty or blank name', () => {
		expect(() => make('People/{name}').folderFor('   ')).toThrow();
	});
});

describe('EntityType.owns', () => {
	it('matches on frontmatter entity type', () => {
		expect(make('People').owns('Elsewhere/a.md', { entityType: 'person' })).toBe(true);
		expect(make('People').owns('Elsewhere/a.md', { kind: 'person' }, 'kind')).toBe(true);
		expect(make('People').owns('Elsewhere/a.md', { entityType: 'other' })).toBe(false);
	});

	it('matches on folder, including sub-folders, not siblings', () => {
		const t = make('People');
		expect(t.owns('People/a.md', {})).toBe(true);
		expect(t.owns('People/Sub/a.md', {})).toBe(true);
		expect(t.owns('PeopleX/a.md', {})).toBe(false);
	});

	it('uses the folder prefix before a placeholder', () => {
		expect(make('People/{name}').owns('People/Ada/Ada.md', {})).toBe(true);
		expect(make('People/{name}').owns('Other/a.md', {})).toBe(false);
	});
});

describe('EntityType.effectiveBasePath', () => {
	const schema = new Schema(1, []);

	it('prefers the stored path', () => {
		const type = new EntityType({ id: 'p', name: 'Person', folder: 'People', schema, basePath: 'Bases/P.base' });
		expect(type.effectiveBasePath).toBe('Bases/P.base');
	});

	it('derives <folder>/<name>.base and does not store it', () => {
		const type = make('People/');
		expect(type.effectiveBasePath).toBe('People/Person.base');
		expect(type.basePath).toBeUndefined();
	});

	it('uses the vault root for a folder-less type', () => {
		expect(make('').effectiveBasePath).toBe('Person.base');
	});

	it('sanitises the name', () => {
		const type = new EntityType({ id: 'p', name: 'A/B: C', folder: 'X', schema });
		expect(type.effectiveBasePath).toBe('X/A-B- C.base');
	});

	it('is undefined for an unsafe name or folder', () => {
		expect(new EntityType({ id: 'p', name: '..', folder: 'X', schema }).effectiveBasePath).toBeUndefined();
		expect(make('../x').effectiveBasePath).toBeUndefined();
		expect(make('People/{name}').effectiveBasePath).toBeUndefined();
	});
});
