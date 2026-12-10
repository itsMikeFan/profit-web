// A made-by-hand Android backup (same shape Backup.kt writes) must come back out of the web app unchanged.
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { ProFitDb, useDb, db } from '../src/data/db'
import { exportBackup, fromBackupRow, importBackup, summary, TABLES } from '../src/data/backup'
import { startPlanned, logSet, deleteSession } from '../src/data/sessions'

const fixture = () => JSON.parse(readFileSync('tests/fixtures/android-backup.json', 'utf8'))
const byId = (rows: { id: string }[]) => [...rows].sort((a, b) => a.id.localeCompare(b.id))

beforeEach(async () => { useDb(new ProFitDb(`test-${Math.random()}`)); await db.open() })

describe('backup', () => {
  it('round-trips an Android backup table by table', async () => {
    const input = fixture()
    expect(summary(input).SetEntry).toBe(1)
    await importBackup(input, false)
    const out = await exportBackup(input.settings)
    // Lists compare as values: Android escapes "/" as "\/" inside its JSON text, the web app doesn't; both parse the same.
    const norm = (t: (typeof TABLES)[number], rows: any[]) => byId(rows.map((r) => fromBackupRow(t, r)) as any)
    for (const t of TABLES) expect(norm(t, (out.tables as any)[t]), t).toEqual(norm(t, input.tables[t]))
    // Booleans stay 0/1 and lists stay JSON text, as Android's importer expects.
    expect((out.tables as any).Plan[0]).toMatchObject({ isActive: 1, isBuiltin: 1 })
    expect(typeof (out.tables as any).Reminder[0].daysOfWeek).toBe('string')
    expect(out).toMatchObject({ format: 'profit-backup', schema: 2, settings: input.settings })
    const ex = await db.Exercise.get('builtin:bench')
    expect([ex!.primaryMuscles, ex!.isBodyweight]).toEqual([['chest'], false])
  })
  it('refuses other files and newer schemas', () => {
    expect(() => summary({ format: 'x' })).toThrow('Not a ProFit backup')
    expect(() => summary({ ...fixture(), schema: 3 })).toThrow('newer app version')
    const bad = fixture(); bad.tables.SetEntry[0].id = ''
    expect(() => summary(bad)).toThrow('SetEntry row 1 has no id')
  })
  it('merge keeps the local row when a date clashes, replace wipes first', async () => {
    await db.BodyWeight.add({ id: 'local', date: '2026-11-30', kg: 75, createdAt: 1, updatedAt: 1 })
    await importBackup(fixture(), false)
    expect((await db.BodyWeight.toArray()).map((w) => w.id)).toEqual(['local'])
    await importBackup(fixture(), true)
    expect((await db.BodyWeight.toArray()).map((w) => w.id)).toEqual(['w1'])
  })
})

describe('sessions', () => {
  it('starts a planned day once per date, logs sets, deletes with its sets', async () => {
    await importBackup(fixture(), false)
    const id = await startPlanned('builtin:upper_lower_12', 'builtin:upper_lower_12:day0', 2, '2026-12-07')
    expect(await startPlanned('builtin:upper_lower_12', 'builtin:upper_lower_12:day0', 2, '2026-12-07')).toBe(id)
    const [card] = await db.SessionExercise.where('sessionId').equals(id).toArray()
    await logSet(card, '2026-12-07', { weightKg: 85, reps: 6, type: 'normal', restSeconds: null, loading: null })
    const s2 = await logSet(card, '2026-12-07', { weightKg: 85, reps: 5, type: 'normal', restSeconds: 150, loading: null })
    expect(s2.setIndex).toBe(2)
    await deleteSession(id)
    expect(await db.SetEntry.count()).toBe(1) // only the backup's set is left
  })
})
