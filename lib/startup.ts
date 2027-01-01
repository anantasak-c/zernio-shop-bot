import { checkConfig } from './config.ts'
import { database, forgetOldMessages, recoverEvents } from './db.ts'
import { processEvent } from './process.ts'
import { keepAnsweringAfterUpgrade } from './shop.ts'

const RECOVER_WITHIN_MS = 60 * 60 * 1000
const KEEP_MESSAGES_MS = 30 * 24 * 60 * 60 * 1000
const ONE_DAY_MS = 24 * 60 * 60 * 1000

export function startup(): void {
  let db: ReturnType<typeof database>
  try {
    db = database()
    for (const warning of checkConfig(db)) console.warn(`! ${warning}`)
    keepAnsweringAfterUpgrade(db)
  } catch (error) {
    console.error(`\nแอปไม่เริ่มทำงาน: ${(error as Error).message}\n`)
    process.exit(1)
  }

  forgetOldMessages(db, KEEP_MESSAGES_MS)
  setInterval(() => forgetOldMessages(db, KEEP_MESSAGES_MS), ONE_DAY_MS).unref()

  void (async () => {
    for (const eventId of recoverEvents(db, RECOVER_WITHIN_MS)) await processEvent(db, eventId)
  })()
}
