import { describe, expect, it } from 'vitest';
import { numberField } from './number-field';

function setup() {
	let current = 30;
	const field = numberField(
		() => current,
		16,
		46,
		(value) => (current = value)
	);
	const input = { value: '', valueAsNumber: NaN };
	const event = { currentTarget: input as HTMLInputElement };
	const enter = (text: string) => {
		input.value = text;
		input.valueAsNumber = text === '' ? NaN : Number(text);
		field.oninput(event);
	};
	return { field, input, event, enter, current: () => current };
}

describe('numberField', () => {
	it('leaves a partial number alone while it is typed', () => {
		const { input, enter, current } = setup();

		enter('4');
		expect([input.value, current()]).toEqual(['4', 30]);
		enter('40');
		expect([input.value, current()]).toEqual(['40', 40]);
	});

	it('clamps on change', () => {
		const { field, input, event, enter, current } = setup();

		enter('90');
		field.onchange(event);

		expect([input.value, current()]).toEqual(['46', 46]);
	});

	it('restores an emptied box without applying anything', () => {
		const { field, input, event, enter, current } = setup();

		enter('');
		field.onchange(event);

		expect([input.value, current()]).toEqual(['30', 30]);
	});
});
