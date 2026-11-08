import { describe, expect, it } from 'vitest';
import { LogLineScanner } from '../../src/services/LogLineScanner';

const scanner = new LogLineScanner();

describe('LogLineScanner', () => {
	it('finds log lines with 1-based line numbers and parses them', () => {
		const text = 'Intro\n- [ ] Lunch [logType:: expense] [cost:: 9]\nplain [cost:: 3]\n- Walk [logType:: note]';
		const found = scanner.scan(text);
		expect(found.map((l) => [l.lineNumber, l.parsed.logTypeId])).toEqual([
			[2, 'expense'],
			[4, 'note'],
		]);
		expect(found[0]?.parsed.get('cost')?.text).toBe('9');
	});

	it('skips YAML frontmatter', () => {
		const text = '---\nnote: "[logType:: expense]"\n---\n- Lunch [logType:: expense]';
		expect(scanner.scan(text).map((l) => l.lineNumber)).toEqual([4]);
	});

	it('skips fenced code blocks and resumes after them', () => {
		const text = ['```', '- A [logType:: expense]', '```', '- B [logType:: expense]', '~~~', '- C [logType:: expense]', '~~~'].join('\n');
		expect(scanner.scan(text).map((l) => l.lineNumber)).toEqual([4]);
	});

	it('does not close a fence with a different marker', () => {
		const text = ['```', '~~~', '- A [logType:: expense]', '```', '- B [logType:: expense]'].join('\n');
		expect(scanner.scan(text).map((l) => l.lineNumber)).toEqual([5]);
	});

	it('handles CRLF text and ignores an unclosed frontmatter marker', () => {
		expect(scanner.scan('---\r\n- A [logType:: expense]\r\n').map((l) => l.lineNumber)).toEqual([2]);
	});

	it('offers a cheap pre-check', () => {
		expect(LogLineScanner.mayContainLogLines('nothing here')).toBe(false);
		expect(LogLineScanner.mayContainLogLines('[logType:: x]')).toBe(true);
	});
});
