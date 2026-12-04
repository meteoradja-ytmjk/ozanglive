const { v4: uuidv4 } = require('uuid');
const { db } = require('../db/database');

/**
 * Isolated Title Bank model for Render Jobs (independent from Broadcast Title Manager)
 */
class RenderTitleBank {
  static initTable() {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run(`
          CREATE TABLE IF NOT EXISTS render_title_folders (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            name TEXT NOT NULL,
            channel_id TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(user_id, name)
          )
        `, (err) => {
          if (err) {
            console.error('Error creating render_title_folders table:', err.message);
            return reject(err);
          }
        });

        db.run(`
          CREATE TABLE IF NOT EXISTS render_title_items (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            folder_id TEXT NOT NULL,
            title TEXT NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (folder_id) REFERENCES render_title_folders(id) ON DELETE CASCADE
          )
        `, (err) => {
          if (err) {
            console.error('Error creating render_title_items table:', err.message);
            return reject(err);
          }
        });

        db.run(`CREATE INDEX IF NOT EXISTS idx_render_title_folders_user ON render_title_folders(user_id)`);
        db.run(`CREATE INDEX IF NOT EXISTS idx_render_title_items_folder ON render_title_items(user_id, folder_id)`, (err) => {
          if (err) console.error('Error creating render_title_items index:', err.message);
          resolve();
        });
      });
    });
  }

  static getFolders(userId) {
    return new Promise((resolve, reject) => {
      db.all(
        `SELECT f.*, COUNT(i.id) AS title_count
         FROM render_title_folders f
         LEFT JOIN render_title_items i ON i.folder_id = f.id AND i.user_id = f.user_id
         WHERE f.user_id = ?
         GROUP BY f.id
         ORDER BY f.created_at ASC`,
        [userId],
        (err, rows) => {
          if (err) return reject(err);
          resolve(rows || []);
        }
      );
    });
  }

  static findFolderById(id, userId) {
    return new Promise((resolve, reject) => {
      db.get(
        `SELECT * FROM render_title_folders WHERE id = ? AND user_id = ?`,
        [id, userId],
        (err, row) => {
          if (err) return reject(err);
          resolve(row || null);
        }
      );
    });
  }

  static createFolder(userId, name, channelId = null) {
    const id = uuidv4();
    const cleanName = String(name || '').trim();
    return new Promise((resolve, reject) => {
      db.run(
        `INSERT INTO render_title_folders (id, user_id, name, channel_id) VALUES (?, ?, ?, ?)`,
        [id, userId, cleanName, channelId || null],
        function(err) {
          if (err) {
            if (err.message.includes('UNIQUE constraint failed')) {
              return reject(new Error('Nama folder sudah ada'));
            }
            return reject(err);
          }
          resolve({ id, user_id: userId, name: cleanName, channel_id: channelId || null, title_count: 0 });
        }
      );
    });
  }

  static renameFolder(id, userId, newName) {
    const cleanName = String(newName || '').trim();
    if (!cleanName) {
      return Promise.reject(new Error('Nama folder wajib diisi'));
    }
    return new Promise((resolve, reject) => {
      db.run(
        `UPDATE render_title_folders SET name = ? WHERE id = ? AND user_id = ?`,
        [cleanName, id, userId],
        function(err) {
          if (err) {
            if (err.message.includes('UNIQUE constraint failed')) {
              return reject(new Error('Nama folder sudah ada'));
            }
            return reject(err);
          }
          resolve({ success: true, updated: this.changes > 0, name: cleanName });
        }
      );
    });
  }

  static deleteFolder(id, userId) {
    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run(`DELETE FROM render_title_items WHERE folder_id = ? AND user_id = ?`, [id, userId]);
        db.run(
          `DELETE FROM render_title_folders WHERE id = ? AND user_id = ?`,
          [id, userId],
          function(err) {
            if (err) return reject(err);
            resolve({ success: true, deleted: this.changes > 0 });
          }
        );
      });
    });
  }

  static getTitles(userId, folderId = null) {
    return new Promise((resolve, reject) => {
      const sql = folderId
        ? `SELECT * FROM render_title_items WHERE user_id = ? AND folder_id = ? ORDER BY rowid ASC`
        : `SELECT * FROM render_title_items WHERE user_id = ? ORDER BY rowid ASC`;
      const params = folderId ? [userId, folderId] : [userId];
      db.all(sql, params, (err, rows) => {
        if (err) return reject(err);
        resolve(rows || []);
      });
    });
  }

  static async bulkImport(userId, folderId, titles) {
    const existing = await this.getTitles(userId, folderId);
    const existingSet = new Set(existing.map(t => (t.title || '').trim().toLowerCase()));
    const toInsert = [];

    for (const raw of titles) {
      const clean = String(raw || '').trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (existingSet.has(key)) continue;
      existingSet.add(key);
      toInsert.push(clean);
    }

    if (toInsert.length === 0) {
      return { inserted: 0, skipped: titles.length };
    }

    return new Promise((resolve, reject) => {
      db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        const stmt = db.prepare(
          `INSERT INTO render_title_items (id, user_id, folder_id, title) VALUES (?, ?, ?, ?)`
        );
        for (const t of toInsert) {
          stmt.run([uuidv4(), userId, folderId, t]);
        }
        stmt.finalize((err) => {
          if (err) {
            db.run('ROLLBACK');
            return reject(err);
          }
          db.run('COMMIT', (commitErr) => {
            if (commitErr) return reject(commitErr);
            resolve({ inserted: toInsert.length, skipped: titles.length - toInsert.length });
          });
        });
      });
    });
  }

  static deleteTitle(id, userId) {
    return new Promise((resolve, reject) => {
      db.run(
        `DELETE FROM render_title_items WHERE id = ? AND user_id = ?`,
        [id, userId],
        function(err) {
          if (err) return reject(err);
          resolve({ success: true, deleted: this.changes > 0 });
        }
      );
    });
  }
}

module.exports = RenderTitleBank;
