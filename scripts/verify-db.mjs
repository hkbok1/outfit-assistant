// 临时校验脚本：列出 SQLite 中的表与每张表的字段
import { DatabaseSync } from 'node:sqlite'

const db = new DatabaseSync('./prisma/dev.db')
const tables = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
  .all()

for (const { name } of tables) {
  const cols = db.prepare(`PRAGMA table_info("${name}")`).all()
  console.log(`${name} (${cols.length} 列): ${cols.map((c) => c.name).join(', ')}`)
}
db.close()
