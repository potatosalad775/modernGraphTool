	describe('toJSON', () => {
		it('returns array of all values', () => {
			frStore.set('a', makeFRDataObject('a'));
			frStore.set('b', makeFRDataObject('b'));
			const json = frStore.toJSON();
			expect(json).toHaveLength(2);
			expect(json.map((o) => o.uuid).sort()).toEqual(['a', 'b']);
		});
	});

	describe('toJSON', () => {
		it('returns a new array (push does not affect store)', () => {
			frStore.set('a', makeFRDataObject('a'));
			const json = frStore.toJSON();
			json.push(makeFRDataObject('extra'));
			expect(frStore.size).toBe(1);
		});

		it('returns empty array when store is empty', () => {
			expect(frStore.toJSON()).toEqual([]);
		});
	});

