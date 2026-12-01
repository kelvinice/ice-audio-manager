<script lang="ts">
  import { onDestroy, onMount } from "svelte";
  import { startMiniBridge, type MiniBridge } from "./lib/miniBridge";
  import CollectionView from "./components/CollectionView.svelte";
  import EqDrawer from "./components/EqDrawer.svelte";
  import HomeView from "./components/HomeView.svelte";
  import IceHubView from "./components/IceHubView.svelte";
  import Icon from "./components/Icon.svelte";
  import ImportPlaylistModal from "./components/ImportPlaylistModal.svelte";
  import LibraryView from "./components/LibraryView.svelte";
  import NowPlayingOverlay from "./components/NowPlayingOverlay.svelte";
  import PlayerBar from "./components/PlayerBar.svelte";
  import PlaylistModal from "./components/PlaylistModal.svelte";
  import QueuePanel from "./components/QueuePanel.svelte";
  import RecognizeView from "./components/RecognizeView.svelte";
  import SearchView from "./components/SearchView.svelte";
  import SettingsView from "./components/SettingsView.svelte";
  import ShortcutsSheet from "./components/ShortcutsSheet.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import TitleBar from "./components/TitleBar.svelte";
  import Toaster from "./components/Toaster.svelte";
  import TopView from "./components/TopView.svelte";
  import { PandoraApp } from "./lib/app.svelte";
  import { audioEngine, playerStore } from "./lib/audio";
  import {
    addLocalFolder,
    clearOfflineCache,
    deleteCachedTrack,
    deletePlaylist,
    removeFromPlaylist,
    removeLocalFolder,
    showMainWindow,
    toggleMiniPlayer,
    renamePlaylist,
    rescanLocalFolders,
  } from "./lib/ipc";
  import { Router } from "./lib/router.svelte";
  import { toasts } from "./lib/toasts.svelte";
  import { handleShortcutKey } from "./lib/shortcutActions";
  import type { Track } from "./lib/types";

  /** The shell: title bar, sidebar, the current page, queue panel, player bar and the sheets over them. */
  const router = new Router();
  const app = new PandoraApp(router);
  let route = $derived(router.route);
  let library = $derived(app.library);
  let currentTrackId = $derived($playerStore.currentTrack?.id ?? null);

  let content: HTMLElement | undefined = $state();
  let titleBar: ReturnType<typeof TitleBar> | undefined = $state();
  let showNowPlaying = $state(false);
  let showEq = $state(false);
  let playlistModalOpen = $state(false);
  let playlistModalTrack = $state<Track | null>(null);
  let importModalOpen = $state(false);
  let shortcutsOpen = $state(false);
  /** The title bar's search text (the app's one search box). */
  let searchQuery = $state("");
  /** Bumped by Enter so Search skips its typing pause. */
  let searchSubmitSeq = $state(0);

  /** The right-hand queue panel; remembered on this machine (a view preference, not library data). */
  const QUEUE_OPEN_KEY = "pandora.queuePanelOpen";
  let queueOpen = $state(readFlag(QUEUE_OPEN_KEY));

  function readFlag(key: string): boolean {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  }

  function toggleQueue() {
    queueOpen = !queueOpen;
    try {
      localStorage.setItem(QUEUE_OPEN_KEY, queueOpen ? "1" : "0");
    } catch {
      // Storage can be unavailable; the panel still toggles for this session.
    }
  }

  $effect(() => {
    document.documentElement.dataset.theme = library.settings.theme;
  });

  // Player errors (a stream that won't play) show as an error toast, then clear.
  $effect(() => {
    const error = $playerStore.error;
    if (!error) return;
    toasts.show(error, { kind: "error", key: "player" });
    playerStore.update((s) => ({ ...s, error: null }));
  });

  // Each page starts at the top, like a new screen.
  $effect(() => {
    void route.tab;
    void route.playlistId;
    void route.collection;
    content?.scrollTo({ top: 0 });
  });

  /** The mini player's link to this window's player (`lib/miniBridge.ts`). */
  let mini: MiniBridge | null = null;

  onMount(() => {
    void app.start();
    void startMiniBridge({
      likedIds: () => app.likedIds,
      theme: () => library.settings.theme,
      proxyPort: () => app.proxyPort,
      toggleLike: (track) => void app.toggleLike(track),
      showMain: () => void showMainWindow(),
    }).then((bridge) => (mini = bridge));
  });
  onDestroy(() => {
    app.stop();
    mini?.stop();
  });

  // Liked songs and the theme aren't in the player store; tell the mini player when they change.
  $effect(() => {
    void app.likedIds;
    void library.settings.theme;
    mini?.refresh();
  });

  function toggleMini() {
    void toggleMiniPlayer().catch((e) => app.showNotice(e instanceof Error ? e.message : String(e)));
  }

  function search(query: string) {
    searchQuery = query;
    if (query.trim() && (route.tab !== "search" || route.collection)) router.navigate("search");
  }

  function submitSearch() {
    searchSubmitSeq += 1;
    if (route.tab !== "search" || route.collection) router.navigate("search");
  }

  // Alt+Left / Alt+Right and the mouse's back / forward buttons, as in a browser; the rest is `lib/shortcuts.ts`.
  function onKey(e: KeyboardEvent) {
    if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      if (e.key === "ArrowLeft") router.goBack();
      else router.goForward();
      return;
    }
    handleShortcutKey(e, {
      toggleLike,
      toggleNowPlaying: () => (showNowPlaying = !showNowPlaying),
      showHelp: () => (shortcutsOpen = true),
    });
  }

  function onHistoryMouse(e: MouseEvent) {
    if (e.button === 3) router.goBack();
    else if (e.button === 4) router.goForward();
  }

  function openPlaylistModal(track: Track | null) {
    playlistModalTrack = track;
    playlistModalOpen = true;
  }

  const play = (track: Track, list?: Track[]) => app.play(track, list);
  const toggleLike = (track: Track) => void app.toggleLike(track);
</script>

<svelte:window onkeydown={onKey} onmouseup={onHistoryMouse} />

<div class="shell">
  <TitleBar
    bind:this={titleBar}
    query={searchQuery}
    onHome={route.tab === "home" && !route.collection}
    onSearchPage={route.tab === "search"}
    canBack={router.canBack}
    canForward={router.canForward}
    iceLive={app.iceStatus.bridgeConnected || app.iceStatus.mode === "embedded"}
    onBack={() => router.goBack()}
    onForward={() => router.goForward()}
    onGoHome={() => router.navigate("home")}
    onSearch={search}
    onSubmitSearch={submitSearch}
    onIdentify={() => router.navigate("recognize")}
    onOpenIce={() => void app.peekIce()}
    onOpenSettings={() => router.navigate("settings")}
    onShowShortcuts={() => (shortcutsOpen = true)}
    onToggleMini={toggleMini}
    onOpenEq={() => (showEq = true)}
    onNewPlaylist={() => openPlaylistModal(null)}
    onImportPlaylist={() => (importModalOpen = true)}
  />
  <div class="main-area">
    <Sidebar
      activeTab={route.tab}
      libraryTab={route.libraryTab}
      selectedPlaylistId={route.playlistId}
      {library}
      proxyPort={app.proxyPort}
      iceStatus={app.iceStatus}
      defaultDevice={app.iceSnapshot?.playback.find((d) => d.isDefault)}
      showIceCard={library.settings.showIceCardInSidebar}
      onNavigate={(tab, playlistId) => {
        router.navigate(tab, playlistId);
        if (tab === "search") titleBar?.focusSearch();
      }}
      onOpenLibraryTab={(tab) => router.openLibrary(tab)}
      onOpenNewPlaylist={() => openPlaylistModal(null)}
      onOpenImportPlaylist={() => (importModalOpen = true)}
    />

    <main class="content" class:beside-panel={queueOpen} bind:this={content}>
      {#if (route.tab === "home" || route.tab === "search") && route.collection}
        <CollectionView
          card={route.collection}
          backLabel={route.tab === "search" ? "Search" : "Home"}
          likedIds={app.likedIds}
          cachedIds={app.cachedIds}
          {currentTrackId}
          isPlaying={$playerStore.playing}
          proxyPort={app.proxyPort}
          onBack={() => router.go({ collection: null })}
          onPlay={play}
          onPlayShuffled={(list) => app.playShuffled(list)}
          onToggleLike={toggleLike}
          onAddToPlaylist={openPlaylistModal}
          onDownload={(track) => void app.download(track)}
          onDownloadAll={(tracks) => void app.downloadAll(tracks)}
          onSave={(name, tracks) => void app.saveCollection(name, tracks)}
        />
      {:else if route.tab === "home"}
        <HomeView
          feed={app.feed}
          loading={app.feedLoading}
          demoMode={app.demoMode}
          history={library.history}
          likedIds={app.likedIds}
          {currentTrackId}
          isPlaying={$playerStore.playing}
          proxyPort={app.proxyPort}
          onPlay={play}
          onToggleLike={toggleLike}
          onOpenPlaylistPicker={openPlaylistModal}
          onOpenCollection={(card) => router.go({ collection: card })}
          onPlayCollection={(card) => void app.playCollection(card)}
          onRefresh={() => void app.refreshHome()}
          onOpenLocal={() => router.openLibrary("local")}
        />
      {:else if route.tab === "search"}
        <SearchView
          localTracks={library.localTracks}
          history={library.history}
          likedIds={app.likedIds}
          cachedIds={app.cachedIds}
          {currentTrackId}
          proxyPort={app.proxyPort}
          query={searchQuery}
          submitSeq={searchSubmitSeq}
          isPlaying={$playerStore.playing}
          onPlay={play}
          onToggleLike={toggleLike}
          onDownload={(track) => void app.download(track)}
          onOpenPlaylistPicker={openPlaylistModal}
          onOpenCollection={(card) => router.go({ collection: card })}
          onPlayCollection={(card) => void app.playCollection(card)}
          onSelectQuery={(q) => {
            searchQuery = q;
            submitSearch();
          }}
          onFocusSearch={() => titleBar?.focusSearch()}
        />
      {:else if route.tab === "top"}
        <TopView
          likedIds={app.likedIds}
          cachedIds={app.cachedIds}
          {currentTrackId}
          isPlaying={$playerStore.playing}
          proxyPort={app.proxyPort}
          onPlay={play}
          onPlayShuffled={(list) => app.playShuffled(list)}
          onToggleLike={toggleLike}
          onAddToPlaylist={openPlaylistModal}
          onDownload={(track) => void app.download(track)}
          onNotify={(msg, kind) => app.showNotice(msg, kind)}
        />
      {:else if route.tab === "recognize"}
        <RecognizeView
          history={library.recognitionHistory}
          likedIds={app.likedIds}
          proxyPort={app.proxyPort}
          onPlay={play}
          onSearchQuery={(q) => {
            searchQuery = q;
            submitSearch();
          }}
          onToggleLike={toggleLike}
          onAddToPlaylist={openPlaylistModal}
          onHistoryChange={(next) => (app.library = next)}
          onNotify={(msg, kind) => app.showNotice(msg, kind)}
        />
      {:else if route.tab === "library"}
        <LibraryView
          {library}
          selectedPlaylistId={route.playlistId}
          tab={route.libraryTab}
          likedIds={app.likedIds}
          cachedIds={app.cachedIds}
          {currentTrackId}
          isPlaying={$playerStore.playing}
          proxyPort={app.proxyPort}
          onTabChange={(libraryTab) => router.go({ libraryTab, playlistId: null })}
          onPlay={play}
          onPlayShuffled={(list) => app.playShuffled(list)}
          onToggleLike={toggleLike}
          onAddFolder={(path) => void app.apply(addLocalFolder(path))}
          onRemoveFolder={(path) => void app.apply(removeLocalFolder(path))}
          onRescan={() => void app.apply(rescanLocalFolders())}
          onDownload={(track) => void app.download(track)}
          onDownloadAll={(tracks) => void app.downloadAll(tracks)}
          onDeleteCached={(id) => void app.apply(deleteCachedTrack(id))}
          onClearCache={() => void app.apply(clearOfflineCache())}
          onSelectPlaylist={(id) => (id === null ? router.openLibrary("playlists") : router.navigate("library", id))}
          onOpenNewPlaylist={() => openPlaylistModal(null)}
          onOpenImportPlaylist={() => (importModalOpen = true)}
          onOpenPlaylistPicker={openPlaylistModal}
          onRenamePlaylist={async (id, name) => {
            await app.apply(renamePlaylist(id, name), `Renamed playlist to "${name}"`);
          }}
          onDeletePlaylist={(id) => {
            void app.apply(deletePlaylist(id), "Playlist deleted").then((ok) => {
              if (ok) router.go({ playlistId: null, libraryTab: "playlists" });
            });
          }}
          onRemoveFromPlaylist={(plId, trackId) => void app.apply(removeFromPlaylist(plId, trackId))}
          onSynced={(next, message) => void app.apply(Promise.resolve(next), message)}
          onAddToThisPlaylist={(plId, track) => void app.toggleInPlaylist(plId, track, false)}
          onReorderPlaylist={(plId, ids) => void app.reorderPlaylist(plId, ids)}
          onDuplicatePlaylist={(plId) => void app.duplicatePlaylist(plId)}
          onSetPlaylistFolder={(plId, folder) => void app.setPlaylistFolder(plId, folder)}
          onSetKeepDownloaded={(plId, on) => void app.setKeepDownloaded(plId, on)}
          onRenamePlaylistFolder={(from, to) => void app.renamePlaylistFolder(from, to)}
          onIgnoreRecommendation={(plId, track) => void app.ignoreRecommendation(plId, track)}
          onUnignoreRecommendation={(plId, trackId) => void app.unignoreRecommendation(plId, trackId)}
          onClearIgnoredRecommendations={(plId) => void app.clearIgnoredRecommendations(plId)}
        />
      {:else if route.tab === "ice"}
        <IceHubView
          iceStatus={app.iceStatus}
          iceSnapshot={app.iceSnapshot}
          iceMeter={app.iceMeter}
          modePref={library.iceModePref}
          onStatusChange={(st) => (app.iceStatus = st)}
          onSnapshotChange={(sn) => (app.iceSnapshot = sn)}
          onModePrefChange={(pref) => (app.library = { ...library, iceModePref: pref })}
        />
      {:else if route.tab === "settings"}
        <SettingsView
          settings={library.settings}
          {library}
          iceStatus={app.iceStatus}
          iceSnapshot={app.iceSnapshot}
          appPaths={app.appPaths}
          onUpdateSettings={(patch) => void app.updateSettings(patch)}
          onResetSettings={() => void app.resetSettings()}
          onSetModePref={(pref) => void app.setModePref(pref)}
          onStatusChange={(st) => (app.iceStatus = st)}
          onOpenEq={() => (showEq = true)}
          onOpenIceHub={() => router.navigate("ice")}
          onRescanLocal={() =>
            void app.apply(rescanLocalFolders(), (next) => `Scanned ${next.localTracks.length} local tracks`)}
          onClearCache={() => void app.apply(clearOfflineCache(), "Removed all downloads")}
          onOpenDownloads={() => router.openLibrary("offline")}
          onNotify={(msg, kind) => app.showNotice(msg, kind)}
        />
      {/if}
    </main>

    {#if queueOpen}
      <QueuePanel
        history={library.history}
        proxyPort={app.proxyPort}
        onClose={toggleQueue}
        onSaveQueue={() => {
          const order = audioEngine.playOrder();
          const day = new Date().toLocaleDateString();
          if (order.length > 0) void app.saveCollection(`Queue ${day}`, order);
        }}
      />
    {/if}
  </div>

  <PlayerBar
    proxyPort={app.proxyPort}
    playbackDevices={app.iceSnapshot?.playback ?? []}
    likedIds={app.likedIds}
    wavyProgress={library.settings.wavyProgress}
    onOpenNowPlaying={() => (showNowPlaying = true)}
    onOpenEq={() => (showEq = true)}
    {queueOpen}
    onToggleQueue={toggleQueue}
    onToggleMini={toggleMini}
    onToggleLike={toggleLike}
    onAddToPlaylist={openPlaylistModal}
  />
</div>

<NowPlayingOverlay
  open={showNowPlaying}
  proxyPort={app.proxyPort}
  likedIds={app.likedIds}
  showRomaji={library.settings.showRomaji}
  animatedCanvas={library.settings.animatedCanvas}
  backdropMotion={library.settings.backdropMotion}
  pulse={library.settings.experimental.beatPulse}
  wavyProgress={library.settings.wavyProgress}
  spinningCover={library.settings.spinningCover}
  onClose={() => (showNowPlaying = false)}
  onToggleLike={toggleLike}
  onAddToPlaylist={openPlaylistModal}
  onToggleRomaji={() => void app.updateSettings({ showRomaji: !library.settings.showRomaji })}
  lyricsStyle={library.settings.lyricsStyle}
  lyricsOffsetMs={currentTrackId ? (library.lyricsOffsets?.[currentTrackId] ?? 0) : 0}
  onSetLyricsOffset={(ms) => {
    if (currentTrackId) void app.setLyricsOffset(currentTrackId, ms);
  }}
  lyricsSync={currentTrackId ? (library.lyricsSyncs?.[currentTrackId] ?? null) : null}
  onSaveLyricsSync={(sync) => (currentTrackId ? app.saveLyricsSync(currentTrackId, sync) : Promise.resolve(false))}
  onSetLyricsStyle={(lyricsStyle) => void app.updateSettings({ lyricsStyle })}
  onToggleCanvas={() => void app.updateSettings({ animatedCanvas: !library.settings.animatedCanvas })}
/>

<EqDrawer open={showEq} onClose={() => (showEq = false)} />

<Toaster />

<ShortcutsSheet open={shortcutsOpen} onClose={() => (shortcutsOpen = false)} />

<PlaylistModal
  open={playlistModalOpen}
  track={playlistModalTrack}
  playlists={library.playlists}
  proxyPort={app.proxyPort}
  onClose={() => (playlistModalOpen = false)}
  onCreatePlaylist={(name, track) => app.createPlaylist(name, track)}
  onToggleTrackInPlaylist={(id, track, inPlaylist) => app.toggleInPlaylist(id, track, inPlaylist)}
/>

<ImportPlaylistModal
  open={importModalOpen}
  onClose={() => (importModalOpen = false)}
  onImported={(res) =>
    void app.apply(Promise.resolve(res.library), `Imported "${res.playlistName}" (${res.importedTracks} tracks)`)}
  onOpenPlaylist={(id) => {
    importModalOpen = false;
    router.navigate("library", id);
  }}
/>

<style>
  /* The title bar, the gaps and the player bar form one frame; sidebar panels and the page sit on it. */
  .shell {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--p-rail);
  }

  .main-area {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: 8px;
  }

  .content {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    position: relative;
    margin: 0 8px 8px 0;
    border-radius: 10px;
    background: radial-gradient(ellipse at 72% -30%, var(--p-glow-1), transparent 55%), var(--p-bg);
  }

  /* The queue panel brings its own right margin; the 8 px gap separates them. */
  .content.beside-panel {
    margin-right: 0;
  }
</style>
