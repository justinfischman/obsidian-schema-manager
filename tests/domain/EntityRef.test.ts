import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../src/domain/EntityRef';

describe('EntityRef', () => {
	it('compares by value and renders a wiki link', () => {
		const a = new EntityRef('person', 'People/Ada.md', 'Ada');
		expect(a.equals(new EntityRef('person', 'People/Ada.md', 'Ada'))).toBe(true);
		expect(a.equals(new EntityRef('person', 'People/Bob.md', 'Ada'))).toBe(false);
		expect(a.toWikiLink()).toBe('[[People/Ada|Ada]]');
	});

	it('uses a custom label', () => {
		expect(new EntityRef('person', 'People/Ada.md', 'Ada').toWikiLink('the boss')).toBe('[[People/Ada|the boss]]');
	});

	it('strips a trailing .md case-insensitively and keeps nested paths', () => {
		expect(new EntityRef('book', 'Library/Booktest/Yay.MD', 'Yay').toWikiLink()).toBe('[[Library/Booktest/Yay|Yay]]');
		expect(new EntityRef('book', 'Notes.md.txt', 'N').toWikiLink()).toBe('[[Notes.md.txt|N]]');
	});

	it('neutralizes brackets, pipes and line breaks in target and label', () => {
		const nasty = new EntityRef('x', 'A/x|y#z^w.md', 'a|b [[c]]#d^e\nf');
		expect(nasty.toWikiLink()).toBe('[[A/x y z w|a b c d e f]]');
		expect(nasty.toWikiLink('[[l]] | m')).toBe('[[A/x y z w|l m]]');
	});
});
