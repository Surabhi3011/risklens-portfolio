// Runs MATCH_SQL in DuckDB-Wasm (Node build) against the published Parquet files.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import type { CommercialAsset } from '../types';
import { MATCH_SQL, needsConfirming, registerUrl, toCommercialAssets } from './commercialMatch';
import type { PortfolioRow } from './validateUpload';

// The package's "exports" hide the types of its Node build, so declare the few members used here.
interface Row {
  toJSON: () => Record<string, unknown>;
}
interface DuckNode {
  createDuckDB: (bundles: unknown, logger: unknown, runtime: unknown) => Promise<{
    instantiate: () => Promise<unknown>;
    registerFileBuffer: (name: string, buffer: Uint8Array) => void;
    connect: () => { query: (sql: string) => { toArray: () => Row[] } };
  }>;
  VoidLogger: new () => unknown;
  NODE_RUNTIME: unknown;
}

const require = createRequire(import.meta.url);
const entry = require.resolve('@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs');
const data = (f: string): string => fileURLToPath(new URL(`../../public/data/${f}`, import.meta.url));

const row = (over: Partial<PortfolioRow>): PortfolioRow => ({
  asset_id: 'X',
  uprn: null,
  postcode: null,
  use: 'commercial',
  tenure: 'rented',
  floor_area_m2: null,
  value_gbp: null,
  asset_name: null,
  building_area_m2: null,
  annual_rent_gbp: null,
  lease_end: null,
  ...over,
});

let query: (sql: string) => Record<string, unknown>[];

beforeAll(async () => {
  const duck = require(entry) as DuckNode;
  const wasm = (f: string) => ({ mainModule: join(dirname(entry), f), mainWorker: '' });
  const db = await duck.createDuckDB({ mvp: wasm('duckdb-mvp.wasm'), eh: wasm('duckdb-eh.wasm') }, new duck.VoidLogger(), duck.NODE_RUNTIME);
  await db.instantiate();
  for (const f of ['commercial_large.parquet', 'commercial_large_no_uprn.parquet', 'uprn_epc.parquet']) {
    db.registerFileBuffer(f, new Uint8Array(readFileSync(data(f))));
  }
  const conn = db.connect();
  query = (sql) => conn.query(sql).toArray().map((r) => r.toJSON());
}, 60_000);

function match(input: PortfolioRow[]): CommercialAsset[] {
  const q = (v: string | null): string => (v === null ? 'NULL' : `'${v}'`);
  const values = input.map((r, i) => `(${String(i)}, ${q(r.uprn)}, ${q(r.postcode)})`).join(',');
  query(`CREATE OR REPLACE TABLE upload AS SELECT * FROM (VALUES ${values}) t(idx, uprn, postcode)`);
  return toCommercialAssets(input, query(MATCH_SQL));
}
const pick = (sql: string): string => String(query(sql)[0]?.v);

describe('commercial matching against the published files', () => {
  it('selects the certificate for a UPRN, with recommendations', () => {
    const uprn = pick(`SELECT uprn AS v FROM 'commercial_large.parquet' WHERE len(recs) > 3 ORDER BY uprn LIMIT 1`);
    const [a] = match([row({ uprn })]);
    expect(a?.certificate?.uprn).toBe(uprn);
    expect(a?.candidates).toEqual([]);
    expect(a?.certificate?.recs?.length).toBeGreaterThan(3);
    expect(a?.certificate?.recs?.[0]?.payback_type).toMatch(/^(short|medium|long|other)$/);
    expect(a?.certificate && registerUrl(a.certificate)).toMatch(/energy-certificate\/\d{4}-\d{4}-\d{4}-\d{4}-\d{4}$/);
  });

  it('finds a small certificate by UPRN in the demo areas', () => {
    const uprn = pick(`SELECT uprn AS v FROM 'uprn_epc.parquet' WHERE use = 'commercial' AND floor_area_m2 < 500 ORDER BY uprn LIMIT 1`);
    const [a] = match([row({ uprn })]);
    expect(a?.certificate?.floor_area_m2).toBeLessThan(500);
    expect(a?.certificate?.la_name).toBeTruthy();
    expect(a?.certificate?.recs).toBeNull();
  });

  it('never selects from a postcode, even with a single candidate', () => {
    const single = pick(`SELECT postcode AS v FROM 'commercial_large.parquet' WHERE postcode NOT IN
      (SELECT postcode FROM 'commercial_large_no_uprn.parquet' WHERE postcode IS NOT NULL)
      GROUP BY postcode HAVING count(*) = 1 ORDER BY postcode LIMIT 1`);
    const [a] = match([row({ postcode: single })]);
    expect(a?.candidates).toHaveLength(1);
    expect(a?.certificate).toBeNull();
    expect(a && needsConfirming(a)).toBe(true);
    expect(a && needsConfirming({ ...a, none_match: true })).toBe(false);
  });

  it('offers certificates that have no UPRN', () => {
    const postcode = pick(`SELECT postcode AS v FROM 'commercial_large_no_uprn.parquet' WHERE postcode IS NOT NULL ORDER BY postcode LIMIT 1`);
    const [a] = match([row({ postcode })]);
    expect(a?.candidates.some((c) => c.uprn === null)).toBe(true);
  });

  it('does not select a UPRN match at another postcode, and offers both places', () => {
    const uprn = pick(`SELECT uprn AS v FROM 'commercial_large.parquet' WHERE postcode IS NOT NULL ORDER BY uprn LIMIT 1`);
    const other = pick(`SELECT max(postcode) AS v FROM 'commercial_large.parquet'`);
    const [a] = match([row({ uprn, postcode: other })]);
    expect(a?.certificate).toBeNull();
    expect(a?.candidates.some((c) => c.uprn === uprn)).toBe(true);
    expect(a?.candidates.some((c) => c.postcode === other)).toBe(true);
  });

  it('falls back to postcode candidates for an unknown UPRN, and leaves an unknown postcode with none', () => {
    const postcode = pick(`SELECT postcode AS v FROM 'commercial_large.parquet' WHERE postcode IS NOT NULL ORDER BY postcode LIMIT 1`);
    const [a, b] = match([row({ uprn: '999999999999', postcode }), row({ postcode: 'ZZ99 9ZZ' })]);
    expect(a?.certificate).toBeNull();
    expect(a?.candidates.length).toBeGreaterThan(0);
    expect(b).toMatchObject({ certificate: null, candidates: [] });
    expect(b && needsConfirming(b)).toBe(false);
  });
});
