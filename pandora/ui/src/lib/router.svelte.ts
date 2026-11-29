import type { CollectionCard } from "./types";

/** The app's pages (sidebar navigation) and the Library page's tabs. */
export type NavTab = "home" | "search" | "top" | "recognize" | "library" | "ice" | "settings";
export type LibraryTab = "liked" | "playlists" | "local" | "offline" | "history";

/** Where the app is: a page, plus the open playlist, Home collection or Library tab. */
export interface Route {
  tab: NavTab;
  playlistId: string | null;
  /** A feed playlist / album opened from Home (shown in place of the Home view). */
  collection: CollectionCard | null;
  libraryTab: LibraryTab;
}

/** How many pages Back remembers. */
const HISTORY_LIMIT = 50;

export function sameRoute(a: Route, b: Route): boolean {
  return (
    a.tab === b.tab &&
    a.playlistId === b.playlistId &&
    a.collection?.browseId === b.collection?.browseId &&
    (a.tab !== "library" || a.libraryTab === b.libraryTab)
  );
}

/** In-app navigation with browser-like Back / Forward (title bar arrows, Alt+←/→, mouse buttons). */
export class Router {
  route = $state<Route>({ tab: "home", playlistId: null, collection: null, libraryTab: "liked" });
  private back = $state<Route[]>([]);
  private forward = $state<Route[]>([]);

  get canBack(): boolean {
    return this.back.length > 0;
  }

  get canForward(): boolean {
    return this.forward.length > 0;
  }

  /** Moves to a new page and records it for Back / Forward. */
  go(patch: Partial<Route>): void {
    const from = this.route;
    const to = { ...from, ...patch };
    if (!sameRoute(from, to)) {
      this.back = [...this.back.slice(1 - HISTORY_LIMIT), from];
      this.forward = [];
    }
    this.route = to;
  }

  /** A sidebar page (or a playlist), closing any open collection. */
  navigate(tab: NavTab, playlistId: string | null = null): void {
    this.go({ tab, playlistId, collection: null });
  }

  /** The Library page on one of its tabs. */
  openLibrary(libraryTab: LibraryTab): void {
    this.go({ tab: "library", playlistId: null, collection: null, libraryTab });
  }

  goBack(): void {
    const to = this.back.at(-1);
    if (!to) return;
    this.forward = [...this.forward, this.route];
    this.back = this.back.slice(0, -1);
    this.route = to;
  }

  goForward(): void {
    const to = this.forward.at(-1);
    if (!to) return;
    this.back = [...this.back, this.route];
    this.forward = this.forward.slice(0, -1);
    this.route = to;
  }
}
