/** The group's own tables, one step per entry, run once per group in order. Add entries; never edit old ones. */
export const GROUP_MIGRATIONS = [
  "CREATE TABLE entries (id TEXT PRIMARY KEY, type TEXT NOT NULL, removed INTEGER NOT NULL DEFAULT 0)",
  // 2026-11-27: who last changed an expense, and in which op.
  "ALTER TABLE entries ADD COLUMN changed_seq INTEGER",
  "ALTER TABLE entries ADD COLUMN changed_by TEXT",
  // …for groups from before, as the log says: one pass over it, the latest add or edit of each expense.
  `UPDATE entries SET changed_seq = last.seq, changed_by = last.author
   FROM (SELECT CASE kind WHEN 'expense.add' THEN id ELSE json_extract(body, '$.id') END AS entry, max(seq) AS seq, author
         FROM kit_ops WHERE kind IN ('expense.add', 'expense.edit') GROUP BY entry) AS last
   WHERE entries.id = last.entry AND entries.type = 'expense'`,
];
