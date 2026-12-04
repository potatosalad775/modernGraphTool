# Utils

**The CrinGraph `phone_book.json` dialect stays readable permanently.** Operators hand-author these
files and most databases predate the current schema. A modernGraphTool-only key must compose with
the dialect, not override it: CrinGraph reads `file` and nothing else, so a key that suppresses
`file` makes the entry unreadable there. Precedent: `variants[]` (`_mergeVariants` in
`metadata-parser.ts`).
