// The server returns at most 1000 rows at a time, so this asks again until nothing is left.
export async function allPages<Row extends Record<Key, string>, Key extends string>(
  key: Key,
  read: (after: string | null) => Promise<Row[]>,
): Promise<Row[]> {
  const all: Row[] = [];
  for (let after: string | null = null; ; ) {
    const page = await read(after);
    if (page.length === 0) return all;
    for (const row of page) all.push(row);
    after = page[page.length - 1][key];
  }
}
