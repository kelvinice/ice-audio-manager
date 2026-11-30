# Pandora library and discovery

> Paths: `ytmusic.rs`, `ytm_feed.rs`, `recommend.rs`, `playlist_import.rs`, `playlist_link.rs`, `playlist_sync.rs`,
> `playlist_edit.rs`; UI `lib/playlistEdit.ts`, `HomeView`, `SearchView`, `CollectionView`, `LibraryView`, `PlaylistView`,
> `PlaylistFolderModal`, `PlaylistRecommendations`, `PlaylistModal`,
> `ImportPlaylistModal`, `SyncPlaylistModal`, `StorageSettings`,
> `Sidebar`, `TrackTable`, `FilterToggle`, `SongRow`, `Shelf`, `CoverTile`, `PageHero` · Part of [Pandora](README.md)

## YouTube Music client (`ytmusic.rs`)

Clean-room InnerTube client over `http.rs`. `search` (songs filter), `browse` (sends the visitor id so pages stay on one
A/B variant), `related(video_id)` (the `next` endpoint with `RDAMVM<id>`, i.e. the song's radio, up to 15 tracks),
`fetch_playlist`, and the stream resolver (`ANDROID_VR`, `IOS`, `ANDROID_MUSIC` clients, then `yt-dlp` on `PATH`).
Audio-only formats get 403 without a proof-of-origin token, so Pandora streams the muxed file and offers no bitrate
setting.

## Home and collections (`ytm_feed.rs`, `HomeView`, `CollectionView`)

Home comes in variants: some lead with a "Quick picks" song list, others only with playlist carousels.
`HomeFeed.shelves` keeps each shelf's title, strapline, songs and collection cards (playlist / album / artist); `home()`
follows two continuations. A card opens with `ytm_collection` (tracks only from the page's own track shelf; album rows
inherit the album cover and name) and `save_collection` stores it as a library playlist. Layout: `Shelf` + `CoverTile`
+ `SongRow`.

## Search (`SearchView`)

The title bar's search field (Ctrl+K, / or Ctrl+L) opens Search after 350 ms of typing; results use `TrackTable` with
add to queue.

## Library (`LibraryView`, `Sidebar`)

Tabs: Playlists (grouped by folder), Favorites, Downloads, Local files, History. A playlist page is `PlaylistView`:
`PageHero` (cover mosaic, play, shuffle, a sort menu, and a menu with rename / sync / download / duplicate / move to a
folder / delete) over `TrackTable`, then recommendations. The sidebar has navigation plus "Your Library" with pinned
Favorites / Downloads and playlist covers, folders first (collapsible, remembered in `localStorage`
`pandora.collapsedFolders`). Adding to playlists from any list goes through `PlaylistModal`.

## Playlist editing (`playlist_edit.rs`, `lib/playlistEdit.ts`)

- Reorder: drag a song in a playlist (a grip shows left of the row on hover, the drop line is the accent colour), or
  Alt+↑ / ↓ on a focused song; off while the filter box is in use. HTML drag and drop needs the main window's
  `dragDropEnabled: false` (Tauri's own file drop otherwise swallows it in WebView2; Pandora takes no dropped files). Sort (title, artist, album, length, date added newest first, reverse) rewrites the order once; there is no undo.
  Both send the whole new order (`reorder_playlist`), which Rust accepts only if it is exactly the playlist's songs;
  the UI shows the new order at once and reloads the library if Rust refuses. Songs not loaded keep their place at
  the end (`fullOrder`).
- Duplicate (`duplicate_playlist`): "<name> (copy)" (then "(copy 2)", …) right after the original, same folder,
  no sync link.
- Folders: `Playlist.folder`, a name (≤ 60 characters). "Move to a folder" (`PlaylistFolderModal`) picks one in use,
  a new one, or none (`set_playlist_folder`); on the Playlists tab a folder's menu renames it or ungroups it
  (`rename_playlist_folder`, blank = ungroup). A folder exists while a playlist is in it.

`TrackTable` is the one song list (playlists, collections, library tabs, search): `#`, title + artist, album, an
optional "Date added" column (`addedAt`; playlists, via `playlistEdit.ts` `addedAt`: "3 days ago", then the date;
hidden under 1080 px), time,
hover actions (like, add to playlist, a queue menu with Play next / Add to queue, download, remove), a filter box from 12 songs
(or a `filter` the page owns: the playlist page's search button, `FilterToggle`, at the end of its action row grows
into the field and folds back on Escape, clear, or leaving it empty), an optional `detail`
column (play counts on "Your top") and optional reordering (`onReorder`). The Title, Album, Date added and Time headers
sort the view only (`lib/trackSort.ts`: A–Z / shortest first, date added newest first; a second click flips it, a third
returns to the list's order). Playing a song plays on in the shown order; reordering is off while sorted. A playlist
page starts unsorted each time it opens.

## Playlist recommendations (`recommend.rs`, `PlaylistRecommendations.svelte`)

Under a playlist's songs: up to 10 songs with play, like and Add (always visible), plus Refresh.

1. `pick_seeds`: up to 5 streamable (`ytmusic`) songs spread evenly over the playlist; `round` shifts them by one place
   so Refresh asks about other songs.
2. `recommend`: one `related` radio per seed, in parallel (`thread::scope`).
3. `rank`: each suggestion scores `1 / (1 + 0.15 × position)` per seed list it is in (seeds that agree add up), ×1.3
   when its main artist is already in the playlist; at most 2 per artist. Left out: songs in the playlist, re-uploads of
   them (same title without bracketed extras + same main artist), and ids in `skip`.

The component loads once per playlist (`{#key playlist.id}` in `LibraryView`); Add removes the song from the list and
adds it to the playlist without reloading; Refresh passes everything shown so far as `skip`. Local-only playlists show
nothing.

## Import (`playlist_import.rs`, `ImportPlaylistModal`)

Public YouTube Music playlists (InnerTube browse), Spotify playlists / albums (public page, no API key; songs matched on
YouTube Music in parallel), or Exportify CSV / M3U / plain tracklists. Progress on `playlist://import/v1`, cancellable.
`spotify.link` short links are followed (best effort: the first `open.spotify.com/playlist|album/<id>` in the page).
A link import saves the canonical link on the playlist (`Playlist.link`); tracklists don't.

## Sync (`playlist_link.rs`, `playlist_sync.rs`, `SyncPlaylistModal`)

Playlist ⋯ menu → Sync. The modal offers "Sync from last link" (saved or imported link) or a new link, then shows a
review; nothing is saved before Apply.

- `preview_playlist_sync` reads the link (`fetch_link`). Spotify songs are matched cheapest first: the link's earlier
  matches (`PlaylistLink.matches`), a playlist song with the same title + main artist (`recommend::song_key_of`), then
  a YouTube Music search. This keeps a re-sync from turning a different search hit into "new + gone".
- `diff`: added = link songs not in the playlist; missing = songs that came from the link last time (`link.trackIds`)
  and are gone from it. On a first or different link every playlist song can be missing. Songs added in Pandora never are.
- The user picks Keep (default) or Remove. `apply_playlist_sync` appends new songs, removes only when asked, and saves
  the link with the new song ids, so kept songs become the user's and aren't asked about again.
- Removing is refused when the list may be cut short (`complete = false`): Spotify's public page lists 100 songs, and
  YouTube Music reading stops at 500 songs or a failed continuation (`browse_tracks` flag).

Link lifetimes (checked 2026-11-28, community sources; no official docs): plain playlist links don't expire, they break
only if the playlist is deleted or made private; `si=` is share tracking. Spotify invite links for private /
collaborative playlists expire after 7 days, and `spotify.link` short links go through a third-party redirect that may
lapse, so only the canonical link is saved. YouTube Mixes (`RD…` except editorial `RDCLAK5uy_`) are rebuilt on each
visit; import and sync add a note.

## Keep downloaded (`offline.rs`, plan F14)

A playlist's menu has "Keep downloaded" (`Playlist.keepDownloaded`, `set_playlist_keep_downloaded`; copied by
Duplicate). While it's on, the `pandora-offline` thread downloads the playlist's YouTube Music songs that aren't
downloaded yet, one at a time, and sends `library://changed/v1` after each. It sleeps until woken (the switch, adding a
song, a sync, a duplicate, startup), never on a timer; a song that fails waits for the next wake. Turning it off keeps
what is downloaded. `LibraryStore::download_track` refuses a song that is already downloading (the keeper and the
"Download songs" button can ask at the same time).

## Downloads, local files and storage (`StorageSettings`)

Download one song, a playlist or a collection (`download_track`); downloads have no size limit. Settings → Storage
shows a Downloads / Artwork usage bar (parts grow by size), the download count and size (View opens Library →
Downloads, where songs are listed and removed), the artwork cache budget, local folders, library counts, file locations
and Reset (its own card, two-step).
