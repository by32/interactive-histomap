#!/usr/bin/env node
// Writes the generated tables in ERRATA.md, between <!-- begin:x --> and
// <!-- end:x --> markers, from public/data. Run it after build-data.mjs;
// tests/data.unit.ts fails while any table is out of date.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { errataBlocks, loadData, withBlocks } from './data/accuracy.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const file = path.join(root, 'ERRATA.md')
fs.writeFileSync(file, withBlocks(fs.readFileSync(file, 'utf8'), errataBlocks(loadData(root))))
console.log('ERRATA.md tables written')
