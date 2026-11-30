// localStorage repository. Owns persistence + the offline queue + the
// "re-read after write, say Done only on match" safety the spec requires.

import type { AppData } from "../core/domain/types";
import { seedData } from "./seed";

const KEY = "dukaan-dost/v1";

export interface Repo {
  load(): AppData;
  save(data: AppData): boolean;
  /** Write then re-read; returns true only if the read-back matches. */
  commit(data: AppData): boolean;
  reset(): AppData;
}

export function makeRepo(storage: Storage = globalThis.localStorage): Repo {
  return {
    load(): AppData {
      try {
        const raw = storage.getItem(KEY);
        if (!raw) return seedData();
        const parsed = JSON.parse(raw) as AppData;
        // merge so newly added seed products exist even on old saves
        return { ...seedData(), ...parsed };
      } catch {
        return seedData();
      }
    },
    save(data) {
      try {
        storage.setItem(KEY, JSON.stringify(data));
        return true;
      } catch {
        return false;
      }
    },
    commit(data) {
      const ok = this.save(data);
      if (!ok) return false;
      const back = this.load();
      // cheap equivalence check: JSON round-trips
      return JSON.stringify(back) === JSON.stringify(data);
    },
    reset() {
      storage.removeItem(KEY);
      const fresh = seedData();
      storage.setItem(KEY, JSON.stringify(fresh));
      return fresh;
    },
  };
}
