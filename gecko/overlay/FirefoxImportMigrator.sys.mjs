/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at http://mozilla.org/MPL/2.0/. */

/*
 * Veilfinch: import bookmarks, history and form history from a Mozilla
 * Firefox profile into the current profile. Unlike FirefoxProfileMigrator
 * (the profile-refresh "pave over" migrator), this migrator merges the data
 * into the existing profile and never copies cookies or saved passwords.
 */

import { AppConstants } from "resource://gre/modules/AppConstants.sys.mjs";
import { MigrationUtils } from "moz-src:///browser/components/migration/MigrationUtils.sys.mjs";
import { MigratorBase } from "moz-src:///browser/components/migration/MigratorBase.sys.mjs";

const lazy = {};

ChromeUtils.defineESModuleGetters(lazy, {
  FormHistory: "resource://gre/modules/FormHistory.sys.mjs",
  PlacesUtils: "resource://gre/modules/PlacesUtils.sys.mjs",
});

const FIREFOX_ROOT_GUIDS = new Set([
  "root________",
  "menu________",
  "toolbar_____",
  "tags________",
  "unfiled_____",
  "mobile______",
]);

const BOOKMARK_ROOT_MAP = [
  ["toolbar_____", "toolbarGuid"],
  ["menu________", "menuGuid"],
  ["unfiled_____", "unfiledGuid"],
  ["mobile______", "mobileGuid"],
];

const HISTORY_PAGE_LIMIT = 5000;

function parseIni(text) {
  let sections = [];
  let current = null;
  for (let rawLine of text.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith(";") || line.startsWith("#")) {
      continue;
    }
    if (line.startsWith("[") && line.endsWith("]")) {
      current = { name: line.slice(1, -1), values: {} };
      sections.push(current);
      continue;
    }
    let eq = line.indexOf("=");
    if (eq > 0 && current) {
      current.values[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
    }
  }
  return sections;
}

function getFirefoxProfileRoots() {
  let home = Services.dirsvc.get("Home", Ci.nsIFile).path;
  if (AppConstants.platform == "win") {
    let appData = Services.dirsvc.get("AppData", Ci.nsIFile).path;
    return [PathUtils.join(appData, "Mozilla", "Firefox")];
  }
  if (AppConstants.platform == "macosx") {
    return [
      PathUtils.join(home, "Library", "Application Support", "Firefox"),
    ];
  }
  return [
    PathUtils.join(home, ".mozilla", "firefox"),
    PathUtils.join(home, "snap", "firefox", "common", ".mozilla", "firefox"),
    PathUtils.join(
      home,
      ".var",
      "app",
      "org.mozilla.firefox",
      ".mozilla",
      "firefox"
    ),
  ];
}

function isImportableUrl(url) {
  if (!url) {
    return false;
  }
  try {
    let parsed = new URL(url);
    return ["http:", "https:", "ftp:", "file:"].includes(parsed.protocol);
  } catch (e) {
    return false;
  }
}

function getCurrentProfileDir() {
  try {
    return Services.dirsvc.get("ProfD", Ci.nsIFile);
  } catch (e) {
    return null;
  }
}

/**
 * Reads rows from a source database. When the source has a non-empty WAL
 * file (Firefox is open), copies the database and its WAL/SHM sidecars to a
 * temporary folder first so the read never touches or locks the real files.
 */
async function withSourceDatabase(sourceDirPath, fileName, callback) {
  let sourcePath = PathUtils.join(sourceDirPath, fileName);
  if (!(await IOUtils.exists(sourcePath))) {
    throw new Error(`${fileName} does not exist`);
  }
  let walPath = sourcePath + "-wal";
  let shmPath = sourcePath + "-shm";
  let tempDir = null;
  try {
    let hasWal = false;
    if (await IOUtils.exists(walPath)) {
      hasWal = (await IOUtils.stat(walPath)).size > 0;
    }
    if (hasWal) {
      tempDir = PathUtils.join(
        PathUtils.tempDir,
        `veilfinch-firefox-import-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2)}`
      );
      await IOUtils.makeDirectory(tempDir);
      let copyPath = PathUtils.join(tempDir, fileName);
      await IOUtils.copy(sourcePath, copyPath);
      await IOUtils.copy(walPath, copyPath + "-wal");
      if (await IOUtils.exists(shmPath)) {
        await IOUtils.copy(shmPath, copyPath + "-shm");
      }
      sourcePath = copyPath;
    }
    return await callback(sourcePath);
  } finally {
    if (tempDir) {
      await IOUtils.remove(tempDir, {
        recursive: true,
        ignoreAbsent: true,
      }).catch(() => {});
    }
  }
}

async function getSourceRows(sourceDirPath, fileName, query, description) {
  return withSourceDatabase(sourceDirPath, fileName, dbPath =>
    MigrationUtils.getRowsFromDBWithoutLocks(dbPath, description, query)
  );
}

const BOOKMARK_ROWS_QUERY = `
  SELECT b.guid AS guid, b.type AS type, parentBookmark.guid AS parentGuid,
         b.position AS position, b.title AS title,
         p.url AS url, p.title AS placeTitle
  FROM moz_bookmarks b
  JOIN moz_bookmarks parentBookmark ON parentBookmark.id = b.parent
  LEFT JOIN moz_places p ON p.id = b.fk
  WHERE b.type IN (1, 2)
  ORDER BY b.parent ASC, b.position ASC
`;

function groupBookmarkRows(rows) {
  let itemsByParent = new Map();
  for (let row of rows) {
    let guid = row.getResultByName("guid");
    if (FIREFOX_ROOT_GUIDS.has(guid)) {
      continue;
    }
    let parent = row.getResultByName("parentGuid");
    let item = {
      guid,
      type: row.getResultByName("type"),
      title: row.getResultByName("title") || "",
      url: row.getResultByName("url") || "",
      placeTitle: row.getResultByName("placeTitle") || "",
    };
    let siblings = itemsByParent.get(parent);
    if (!siblings) {
      siblings = [];
      itemsByParent.set(parent, siblings);
    }
    siblings.push(item);
  }
  return itemsByParent;
}

function convertBookmarkChildren(itemsByParent, parentGuid, visiting, counts) {
  let result = [];
  for (let item of itemsByParent.get(parentGuid) || []) {
    if (item.type == 2) {
      if (visiting.has(item.guid)) {
        continue;
      }
      visiting.add(item.guid);
      let children = convertBookmarkChildren(
        itemsByParent,
        item.guid,
        visiting,
        counts
      );
      visiting.delete(item.guid);
      result.push({
        type: lazy.PlacesUtils.bookmarks.TYPE_FOLDER,
        title: item.title,
        children,
      });
      counts.folders++;
    } else if (item.type == 1 && isImportableUrl(item.url)) {
      result.push({
        type: lazy.PlacesUtils.bookmarks.TYPE_BOOKMARK,
        url: item.url,
        title: item.title || item.placeTitle || item.url,
      });
      counts.bookmarks++;
    }
  }
  return result;
}

function buildBookmarkForest(rows) {
  let itemsByParent = groupBookmarkRows(rows);
  let visiting = new Set();
  let counts = { bookmarks: 0, folders: 0 };
  let forest = [];
  for (let [sourceGuid, placesProperty] of BOOKMARK_ROOT_MAP) {
    let children = convertBookmarkChildren(
      itemsByParent,
      sourceGuid,
      visiting,
      counts
    );
    if (children.length) {
      forest.push({
        children,
        parentGuid: lazy.PlacesUtils.bookmarks[placesProperty],
      });
    }
  }
  return { forest, counts };
}

async function createBookmarksResource(sourceDirPath) {
  let rows;
  try {
    rows = await getSourceRows(
      sourceDirPath,
      "places.sqlite",
      BOOKMARK_ROWS_QUERY,
      "Firefox bookmarks"
    );
  } catch (e) {
    console.error(e);
    return null;
  }
  let { forest, counts } = buildBookmarkForest(rows);
  let available = counts.bookmarks + counts.folders;
  if (!available) {
    return null;
  }
  return {
    type: MigrationUtils.resourceTypes.BOOKMARKS,
    available,
    migrate(aCallback) {
      (async () => {
        for (let root of forest) {
          if (root.children.length) {
            await MigrationUtils.insertManyBookmarksWrapper(
              root.children,
              root.parentGuid
            );
          }
        }
      })().then(
        () => aCallback(true),
        ex => {
          console.error(ex);
          aCallback(false);
        }
      );
    },
  };
}

function getHistoryMaxAgeMicroseconds() {
  let maxAge =
    MigrationUtils.HISTORY_MAX_AGE_IN_MILLISECONDS || 180 * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((Date.now() - maxAge) * 1000));
}

async function createHistoryResource(sourceDirPath) {
  let maxAge = getHistoryMaxAgeMicroseconds();
  let countQuery = `
    SELECT COUNT(*) AS n FROM (
      SELECT p.id
      FROM moz_places p
      JOIN moz_historyvisits v ON v.place_id = p.id
      WHERE v.visit_date >= ${maxAge}
      GROUP BY p.id
      LIMIT ${HISTORY_PAGE_LIMIT}
    )
  `;
  let available = 0;
  try {
    let rows = await getSourceRows(
      sourceDirPath,
      "places.sqlite",
      countQuery,
      "Firefox history"
    );
    available = rows.length ? Number(rows[0].getResultByName("n")) || 0 : 0;
  } catch (e) {
    console.error(e);
    return null;
  }
  if (!available) {
    return null;
  }
  let visitQuery = `
    WITH pages AS (
      SELECT p.id AS id, MAX(v.visit_date) AS lastVisit
      FROM moz_places p
      JOIN moz_historyvisits v ON v.place_id = p.id
      WHERE v.visit_date >= ${maxAge}
      GROUP BY p.id
      ORDER BY lastVisit DESC
      LIMIT ${HISTORY_PAGE_LIMIT}
    )
    SELECT p.id AS id, p.url AS url, p.title AS title,
           v.visit_date AS visitDate, v.visit_type AS visitType
    FROM pages
    JOIN moz_places p ON p.id = pages.id
    JOIN moz_historyvisits v ON v.place_id = pages.id
    WHERE v.visit_date >= ${maxAge}
    ORDER BY pages.lastVisit DESC, v.visit_date ASC
  `;
  return {
    type: MigrationUtils.resourceTypes.HISTORY,
    available,
    migrate(aCallback) {
      (async () => {
        let rows = await getSourceRows(
          sourceDirPath,
          "places.sqlite",
          visitQuery,
          "Firefox history"
        );
        let transitions = new Set(
          Object.values(lazy.PlacesUtils.history.TRANSITIONS)
        );
        let fallbackTransition = lazy.PlacesUtils.history.TRANSITIONS.LINK;
        let pages = new Map();
        for (let row of rows) {
          let url = row.getResultByName("url");
          if (!isImportableUrl(url)) {
            continue;
          }
          let id = row.getResultByName("id");
          let pageInfo = pages.get(id);
          if (!pageInfo) {
            try {
              pageInfo = {
                title: row.getResultByName("title") || url,
                url: new URL(url),
                visits: [],
              };
            } catch (e) {
              continue;
            }
            pages.set(id, pageInfo);
          }
          let visitDate = Number(row.getResultByName("visitDate"));
          if (!Number.isFinite(visitDate) || visitDate <= 0) {
            continue;
          }
          let date = new Date(Math.floor(visitDate / 1000));
          if (!Number.isFinite(date.getTime())) {
            continue;
          }
          let transition = Number(row.getResultByName("visitType"));
          if (!transitions.has(transition)) {
            transition = fallbackTransition;
          }
          pageInfo.visits.push({ transition, date });
        }
        let pageInfos = [...pages.values()].filter(p => p.visits.length);
        if (pageInfos.length) {
          await MigrationUtils.insertVisitsWrapper(pageInfos);
        }
      })().then(
        () => aCallback(true),
        ex => {
          console.error(ex);
          aCallback(false);
        }
      );
    },
  };
}

async function createFormDataResource(sourceDirPath) {
  let formPath = PathUtils.join(sourceDirPath, "formhistory.sqlite");
  if (!(await IOUtils.exists(formPath))) {
    return null;
  }
  let available = 0;
  try {
    let rows = await getSourceRows(
      sourceDirPath,
      "formhistory.sqlite",
      "SELECT COUNT(*) AS n FROM moz_formhistory",
      "Firefox form history"
    );
    available = rows.length ? Number(rows[0].getResultByName("n")) || 0 : 0;
  } catch (e) {
    console.error(e);
    return null;
  }
  if (!available) {
    return null;
  }
  return {
    type: MigrationUtils.resourceTypes.FORMDATA,
    available,
    migrate(aCallback) {
      (async () => {
        let rows = await getSourceRows(
          sourceDirPath,
          "formhistory.sqlite",
          "SELECT fieldname, value, timesUsed, firstUsed, lastUsed FROM moz_formhistory",
          "Firefox form history"
        );
        let addOps = [];
        for (let row of rows) {
          let fieldname = row.getResultByName("fieldname");
          let value = row.getResultByName("value");
          if (!fieldname || !value) {
            continue;
          }
          try {
            if (await lazy.FormHistory.count({ fieldname, value })) {
              continue;
            }
          } catch (e) {
            // If the existing history cannot be checked, try the add; a
            // duplicate is reported as a failed insert instead of data loss.
          }
          let timesUsed = Number(row.getResultByName("timesUsed"));
          let firstUsed = Number(row.getResultByName("firstUsed"));
          let lastUsed = Number(row.getResultByName("lastUsed"));
          addOps.push({
            op: "add",
            fieldname,
            value,
            timesUsed: Number.isFinite(timesUsed) && timesUsed > 0 ? timesUsed : 1,
            firstUsed: Number.isFinite(firstUsed) && firstUsed > 0 ? firstUsed : undefined,
            lastUsed: Number.isFinite(lastUsed) && lastUsed > 0 ? lastUsed : undefined,
          });
        }
        if (addOps.length) {
          await MigrationUtils.insertFormHistoryWrapper(addOps);
        }
      })().then(
        () => aCallback(true),
        ex => {
          console.error(ex);
          aCallback(false);
        }
      );
    },
  };
}

export class FirefoxImportMigrator extends MigratorBase {
  static get key() {
    return "firefox";
  }

  static get displayNameL10nID() {
    return "migration-wizard-migrator-display-name-firefox";
  }

  /**
   * Lists Firefox profiles from the standard Firefox profiles.ini locations
   * (Windows, macOS, Linux, Snap and Flatpak). The current profile is never
   * included.
   *
   * @returns {Promise<Map<string, object>>} map keyed by profile path.
   */
  async getAllProfiles() {
    let allProfiles = new Map();
    let currentProfileDir = getCurrentProfileDir();
    for (let root of getFirefoxProfileRoots()) {
      let iniPath = PathUtils.join(root, "profiles.ini");
      if (!(await IOUtils.exists(iniPath))) {
        continue;
      }
      let sections;
      try {
        sections = parseIni(await IOUtils.readUTF8(iniPath));
      } catch (e) {
        console.error(e);
        continue;
      }
      let installDefaults = new Set();
      for (let section of sections) {
        if (section.name.startsWith("Install") && section.values.Default) {
          installDefaults.add(section.values.Default.toLowerCase());
        }
      }
      let entries = [];
      for (let section of sections) {
        if (!section.name.startsWith("Profile") || !section.values.Path) {
          continue;
        }
        let isRelative = section.values.IsRelative != "0";
        let dirPath = isRelative
          ? PathUtils.join(root, section.values.Path)
          : section.values.Path;
        let dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
        try {
          dir.initWithPath(dirPath);
        } catch (e) {
          continue;
        }
        if (
          !dir.exists() ||
          !dir.isReadable() ||
          (currentProfileDir && dir.equals(currentProfileDir))
        ) {
          continue;
        }
        let key =
          AppConstants.platform == "win" ? dirPath.toLowerCase() : dirPath;
        if (allProfiles.has(key)) {
          continue;
        }
        let isDefault =
          installDefaults.has(section.values.Path.toLowerCase()) ||
          section.values.Default == "1";
        let name =
          section.values.Name || PathUtils.filename(dirPath) || "default";
        entries.push({ key, dirPath, name, isDefault, order: entries.length });
      }
      entries.sort(
        (a, b) =>
          Number(b.isDefault) - Number(a.isDefault) || a.order - b.order
      );
      for (let entry of entries) {
        if (!allProfiles.has(entry.key)) {
          allProfiles.set(entry.key, { id: entry.dirPath, name: entry.name });
        }
      }
    }
    return allProfiles;
  }

  async getSourceProfiles() {
    let profiles = await this.getAllProfiles();
    return [...profiles.values()].map(profile => ({
      id: profile.id,
      name: profile.name || PathUtils.filename(profile.id) || "default",
    }));
  }

  getSourceProfileDir(aProfile) {
    let id = typeof aProfile == "string" ? aProfile : aProfile?.id;
    if (!id) {
      return null;
    }
    let dir = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
    try {
      dir.initWithPath(id);
    } catch (e) {
      return null;
    }
    if (!dir.exists() || !dir.isReadable()) {
      return null;
    }
    let currentProfileDir = getCurrentProfileDir();
    if (currentProfileDir && dir.equals(currentProfileDir)) {
      return null;
    }
    return dir;
  }

  async getResources(aProfile) {
    let sourceDir = this.getSourceProfileDir(aProfile);
    if (!sourceDir) {
      return null;
    }
    let sourceDirPath = sourceDir.path;
    let resources = await Promise.all([
      createBookmarksResource(sourceDirPath),
      createHistoryResource(sourceDirPath),
      createFormDataResource(sourceDirPath),
    ]);
    return resources.filter(resource => resource);
  }
}
