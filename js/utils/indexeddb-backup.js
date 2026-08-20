// IndexedDB Backup Helper
// Provides a silent full-backup layer for localStorage data.
// A daily snapshot of all sInline_* keys is stored as a single entry in IndexedDB.
// When localStorage is cleared (cache clear, iOS 7-day eviction),
// data is automatically restored on app start, or can be restored
// manually via the Download/Upload backup buttons on the Team Selection page.

const IDBBackup = (() => {
  const DB_NAME = 'SmartHockeyInlineBackup';
  const STORE_NAME = 'appData';
  const DB_VERSION = 1;
  const BACKUP_KEY = 'fullBackup';
  const PREFIX = 'sInline_';

  let _dbPromise = null;
  let _unavailable = false;

  function _openDB() {
    if (_unavailable) return Promise.reject(new Error('IndexedDB unavailable'));
    if (_dbPromise) return _dbPromise;

    _dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        _unavailable = true;
        reject(new Error('IndexedDB not supported'));
        return;
      }

      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = (event) => {
        resolve(event.target.result);
      };

      request.onerror = (event) => {
        _dbPromise = null;
        _unavailable = true;
        reject(event.target.error);
      };
    });

    return _dbPromise;
  }

  function _put(key, value) {
    return _openDB().then((db) => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.put(value, key);
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
      });
    });
  }

  function _get(key) {
    return _openDB().then((db) => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = (e) => resolve(e.target.result !== undefined ? e.target.result : null);
        req.onerror = (e) => reject(e.target.error);
      });
    });
  }

  function _delete(key) {
    return _openDB().then((db) => {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const req = store.delete(key);
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
      });
    });
  }

  // Reads ALL sInline_* keys from localStorage and saves them as one JSON entry.
  // Critical safety rule: never overwrite the backup if the new snapshot has fewer
  // keys than the previously saved snapshot (prevents resets from destroying backups).
  function saveFullBackup() {
    try {
      const data = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(PREFIX)) {
          data[key] = localStorage.getItem(key);
        }
      }
      const newCount = Object.keys(data).length;
      if (newCount === 0) {
        return Promise.resolve();
      }
      return _get(BACKUP_KEY).then((existing) => {
        const oldCount = (existing && existing.keyCount) ? existing.keyCount : 0;
        if (newCount < oldCount) {
          return Promise.resolve(); // refuse to overwrite a richer backup with a sparser snapshot
        }
        const entry = { data, keyCount: newCount, backupTimestamp: Date.now() };
        return _put(BACKUP_KEY, entry).catch(() => {});
      }).catch(() => {});
    } catch (e) {
      return Promise.resolve();
    }
  }

  // Returns the stored backup data object (plain key-value pairs) or null.
  function loadFullBackup() {
    return _get(BACKUP_KEY).then((entry) => {
      return (entry && entry.data) ? entry.data : null;
    }).catch(() => null);
  }

  // Returns the stored backup object (with .data, .keyCount and .backupTimestamp) or null.
  function getFullBackup() {
    return _get(BACKUP_KEY).catch(() => null);
  }

  // Returns the timestamp of the last backup, or null.
  function getBackupTimestamp() {
    return getFullBackup().then((entry) => {
      return entry ? entry.backupTimestamp : null;
    }).catch(() => null);
  }

  // Writes all key-value pairs from the backup back into localStorage.
  // Returns the number of restored keys.
  function restoreFullBackup() {
    return getFullBackup().then((entry) => {
      if (!entry || !entry.data) return 0;
      let count = 0;
      Object.keys(entry.data).forEach((key) => {
        try {
          localStorage.setItem(key, entry.data[key]);
          count++;
        } catch (e) {
          console.warn('[IDBBackup] Could not restore key:', key, e);
        }
      });
      return count;
    });
  }

  // Deletes the backup entry from IndexedDB.
  function clearBackup() {
    return _delete(BACKUP_KEY).catch(() => {});
  }

  return { saveFullBackup, loadFullBackup, getFullBackup, getBackupTimestamp, restoreFullBackup, clearBackup };
})();

// Request persistent storage to reduce eviction risk (fire and forget)
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}
