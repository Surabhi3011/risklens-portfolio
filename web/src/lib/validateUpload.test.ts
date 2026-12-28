import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Papa from 'papaparse';
import { describe, expect, it } from 'vitest';
import { decodeCsv, normalisePostcode, parseDate, validateUpload } from './validateUpload';

function parse(csv: string): ReturnType<typeof validateUpload> {
  const res = Papa.parse<Record<string, string>>(csv, { header: true, skipEmptyLines: 'greedy' });
  return validateUpload(res.meta.fields ?? [], res.data);
}

describe('normalisePostcode', () => {
  it('normalises to pcds form', () => {
    expect(normalisePostcode('yo305nj')).toBe('YO30 5NJ');
    expect(normalisePostcode(' SW1A  1AA ')).toBe('SW1A 1AA');
    expect(normalisePostcode('W1 1AA')).toBe('W1 1AA');
    expect(normalisePostcode('not a postcode')).toBeNull();
  });
});

describe('validateUpload', () => {
  it('accepts the published sample CSV with no errors', () => {
    const csv = readFileSync(fileURLToPath(new URL('../../public/data/portfolio_sample.csv', import.meta.url)), 'utf-8');
    const r = parse(csv);
    expect(r.errors).toEqual([]);
    expect(r.rows).toHaveLength(180);
    expect(r.rows[0]).toMatchObject({ asset_id: 'RL-0001', use: 'residential', tenure: 'rented' });
  });

  it('normalises values and allows £ and commas in amounts', () => {
    const r = parse(
      'Asset_ID,UPRN,Postcode,Use,Tenure,floor_area_m2,value_gbp\n' +
        'A1,,yo305nj,Residential,Owner-Occupied,85.5,"£250,000"\n',
    );
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toEqual({
      asset_id: 'A1',
      uprn: null,
      postcode: 'YO30 5NJ',
      use: 'residential',
      tenure: 'owner_occupied',
      floor_area_m2: 85.5,
      value_gbp: 250000,
      asset_name: null,
      building_area_m2: null,
      annual_rent_gbp: null,
      lease_end: null,
    });
  });

  it('reports missing required columns at file level', () => {
    const r = parse('asset_id,use\nA1,residential\n');
    expect(r.rows).toEqual([]);
    expect(r.errors.map((e) => e.message)).toEqual([
      'Missing required column "tenure".',
      'The file needs a "uprn" column, a "postcode" column, or both.',
    ]);
  });

  it('reports row-level errors with file line numbers', () => {
    const r = parse(
      'asset_id,uprn,postcode,use,tenure,value_gbp\n' +
        'A1,123,,residential,rented,\n' + // line 2: ok
        'A1,456,,residential,rented,\n' + // line 3: duplicate id
        'A3,12ab,,office,leased,-5\n' + // line 4: bad uprn, use, tenure, value
        'A4,,,commercial,rented,\n' + // line 5: no uprn or postcode
        'A5,,ZZ,commercial,rented,\n', // line 6: bad postcode
    );
    expect(r.rows.map((x) => x.asset_id)).toEqual(['A1']);
    const at = (line: number): string[] => r.errors.filter((e) => e.line === line).map((e) => e.column ?? '-');
    expect(at(3)).toEqual(['asset_id']);
    expect(at(4)).toEqual(['uprn', 'use', 'tenure', 'value_gbp']);
    expect(at(5)).toEqual(['-']);
    expect(at(6)).toEqual(['postcode']);
  });

  it('reads the V2 commercial columns, and use defaults to commercial', () => {
    const r = parse(
      'asset_id,asset_name,postcode,tenure,building_area_m2,annual_rent_gbp,lease_end\n' +
        'B1,Mill House,LS1 1AA,rented,"2,400","£420,000",24/03/2028\n' +
        'B2,,LS1 1AA,rented,,,\n' +
        'B3,,LS1 1AA,rented,,0,\n',
    );
    expect(r.errors).toEqual([]);
    expect(r.rows[0]).toMatchObject({
      use: 'commercial',
      asset_name: 'Mill House',
      building_area_m2: 2400,
      annual_rent_gbp: 420000,
      lease_end: '2028-03-24',
    });
    expect(r.rows[1]).toMatchObject({ asset_name: null, building_area_m2: null, annual_rent_gbp: null, lease_end: null });
    expect(r.rows[2]?.annual_rent_gbp).toBe(0); // vacant is not the same as unknown
  });

  it('rejects bad V2 values and warns when a UPRN is repeated', () => {
    const r = parse(
      'asset_id,uprn,tenure,building_area_m2,annual_rent_gbp,lease_end\n' +
        'B1,5,rented,-1,abc,31/02/2028\n' +
        'B2,6,rented,,,\n' +
        'B3,6,rented,,,\n',
    );
    expect(r.errors.map((e) => e.column)).toEqual(['building_area_m2', 'annual_rent_gbp', 'lease_end']);
    expect(r.warnings.map((w) => w.message)).toEqual(['UPRN 6 is on lines 3 and 4. Both rows are counted.']);
  });

  it('reads Excel files saved as Windows-1252 or UTF-8, and UPRNs with leading zeros', () => {
    const text = 'asset_id,uprn,tenure,annual_rent_gbp\nB1,000025097043,rented,"£100,000"\n';
    const latin1 = Uint8Array.from(text, (ch) => ch.charCodeAt(0)); // "£" is the single byte A3
    for (const bytes of [latin1, new TextEncoder().encode(`\ufeff${text}`)]) {
      const r = parse(decodeCsv(bytes.buffer));
      expect(r.errors).toEqual([]);
      expect(r.rows[0]).toMatchObject({ asset_id: 'B1', uprn: '25097043', annual_rent_gbp: 100_000 });
    }
  });

  it('parses ISO and UK dates only', () => {
    expect(parseDate('2028-03-24')).toBe('2028-03-24');
    expect(parseDate('4/3/2028')).toBe('2028-03-04');
    expect(parseDate('03/24/2028')).toBeNull();
    expect(parseDate('24/03/28')).toBeNull();
    expect(parseDate('2028')).toBeNull();
  });

  it('warns about unknown columns but still validates', () => {
    const r = parse('asset_id,uprn,use,tenure,notes\nA1,1,residential,rented,hello\n');
    expect(r.errors).toEqual([]);
    expect(r.warnings[0]?.message).toContain('notes');
  });
});
