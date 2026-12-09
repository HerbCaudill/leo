import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { describe, expect, test } from "vitest"

import { readWhatsAppMessages } from "../readWhatsAppMessages.ts"

describe("readWhatsAppMessages", () => {
  test("returns named transcripts of recent chats, marking archived ones and skipping status updates", () => {
    const directory = mkdtempSync(join(tmpdir(), "whatsapp-"))
    const databasePath = join(directory, "ChatStorage.sqlite")
    createChatStorage(databasePath)
    createContacts(join(directory, "ContactsV2.sqlite"))

    expect(
      readWhatsAppMessages({
        databasePath,
        since: new Date("2026-10-05T00:00:00+02:00"),
        timeZone: "Europe/Madrid",
      }),
    ).toEqual({
      source: "WhatsApp",
      status: "complete",
      conversations: [
        {
          name: "Ann Lee",
          transcript: [
            "2026-10-06 09:00 Ann Lee: Are you free Friday?",
            "2026-10-06 09:30 You: Yes, after lunch",
            "2026-10-06 09:31 Ann Lee: [image] The menu",
          ].join("\n"),
        },
        {
          name: "Neighbors",
          archived: true,
          transcript: [
            "2026-10-07 20:00 Bo Ruiz: Water is off tomorrow",
            "2026-10-07 20:02 +34600333444: [voice note]",
          ].join("\n"),
        },
      ],
    })
  })

  test("reports the access problem instead of an empty result", () => {
    const result = readWhatsAppMessages({
      databasePath: join(tmpdir(), "missing", "ChatStorage.sqlite"),
      since: new Date("2026-10-05T00:00:00+02:00"),
      timeZone: "Europe/Madrid",
    })

    expect(result).toMatchObject({ source: "WhatsApp", status: "unavailable" })
    expect(result.reason).toContain("WhatsApp Desktop")
  })
})

/** Build a minimal WhatsApp Desktop ChatStorage.sqlite with the columns the reader uses. */
function createChatStorage(path: string): void {
  const database = new DatabaseSync(path)
  database.exec(`
    CREATE TABLE ZWACHATSESSION (
      Z_PK INTEGER PRIMARY KEY, ZSESSIONTYPE INTEGER, ZARCHIVED INTEGER, ZREMOVED INTEGER,
      ZCONTACTJID TEXT, ZPARTNERNAME TEXT
    );
    CREATE TABLE ZWAGROUPMEMBER (
      Z_PK INTEGER PRIMARY KEY, ZMEMBERJID TEXT, ZCONTACTNAME TEXT, ZFIRSTNAME TEXT
    );
    CREATE TABLE ZWAMEDIAITEM (Z_PK INTEGER PRIMARY KEY, ZTITLE TEXT);
    CREATE TABLE ZWAMESSAGE (
      Z_PK INTEGER PRIMARY KEY, ZCHATSESSION INTEGER, ZMESSAGEDATE REAL, ZISFROMME INTEGER,
      ZMESSAGETYPE INTEGER, ZTEXT TEXT, ZGROUPMEMBER INTEGER, ZMEDIAITEM INTEGER, ZPUSHNAME TEXT
    );
    INSERT INTO ZWACHATSESSION VALUES
      (1, 0, 0, 0, '34600111222@s.whatsapp.net', 'Ann Lee'),
      (2, 1, 1, 0, '123-456@g.us', 'Neighbors'),
      (3, 3, 0, 0, 'status@broadcast', NULL);
    INSERT INTO ZWAGROUPMEMBER VALUES
      (1, '111222@lid', '', NULL),
      (2, '34600333444@s.whatsapp.net', NULL, NULL);
    INSERT INTO ZWAMEDIAITEM VALUES (1, 'The menu'), (2, NULL);
  `)
  const insert = database.prepare("INSERT INTO ZWAMESSAGE VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
  const messages: [
    number,
    number,
    string,
    number,
    number,
    string | null,
    number | null,
    number | null,
  ][] = [
    [1, 1, "2026-10-04T09:00:00+02:00", 0, 0, "Too old to include", null, null],
    [2, 1, "2026-10-06T09:00:00+02:00", 0, 0, "Are you free Friday?", null, null],
    [3, 1, "2026-10-06T09:30:00+02:00", 1, 0, "Yes, after lunch", null, null],
    [4, 1, "2026-10-06T09:31:00+02:00", 0, 1, null, null, 1],
    [5, 2, "2026-10-07T20:00:00+02:00", 0, 0, "Water is off tomorrow", 1, null],
    [6, 2, "2026-10-07T20:01:00+02:00", 0, 6, "Bo Ruiz added you", null, null],
    [7, 2, "2026-10-07T20:02:00+02:00", 0, 3, null, 2, 2],
    [8, 3, "2026-10-07T21:00:00+02:00", 0, 0, "A status update", null, null],
  ]
  for (const [id, chat, date, fromMe, type, text, member, media] of messages)
    insert.run(
      id,
      chat,
      Date.parse(date) / 1000 - 978_307_200,
      fromMe,
      type,
      text,
      member,
      media,
      null,
    )
  database.close()
}

/** Build WhatsApp's address book, which names group members stored under privacy IDs. */
function createContacts(path: string): void {
  const database = new DatabaseSync(path)
  database.exec(`
    CREATE TABLE ZWAADDRESSBOOKCONTACT (
      Z_PK INTEGER PRIMARY KEY, ZFULLNAME TEXT, ZGIVENNAME TEXT, ZLASTNAME TEXT,
      ZBUSINESSNAME TEXT, ZLID TEXT, ZWHATSAPPID TEXT
    );
    INSERT INTO ZWAADDRESSBOOKCONTACT VALUES
      (1, 'Bo Ruiz', 'Bo', 'Ruiz', NULL, '111222@lid', '34600222333@s.whatsapp.net');
  `)
  database.close()
}
