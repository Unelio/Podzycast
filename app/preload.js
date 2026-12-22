'use strict';

const { ipcRenderer, contextBridge } = require('electron');
const sidebar = require('./js/domain/sidebar');
const feed = require('./js/domain/feed');
const opml = require('./js/domain/import_export');
const search = require('./js/domain/search');
const global = require('./js/helper/helper_global');
const navigation = require('./js/helper/helper_navigation');
const entries = require('./js/helper/helper_entries');
const favorite = require('./js/helper/favorite');
const audioPlayer = require('./js/domain/player');
const playlist = require('./js/domain/playlist');
const darkMode = require('./js/domain/dark_mode');
const nav = require('./js/domain/nav');
const request = require('./js/domain/request');
const { ITunesSearchApi } = require('./js/classes/itunes_search_api');

function startBackgroundFeedRefresh() {
    const refresh = () => {
        const feedPromise = feed.readFeeds();

        if (feedPromise && typeof feedPromise.then === 'function') {
            feedPromise.then((insertedEpisodes) => {
                const episodesMenu = document.getElementById('menu-episodes');

                if (episodesMenu !== null && episodesMenu.classList.contains('selected')) {
                    nav.appendNewEpisodes(insertedEpisodes);
                }

                navigation.setItemCounts();
            });
        }
    };

    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(refresh, { timeout: 1000 });
    } else {
        setTimeout(refresh, 0);
    }
}

window.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        Promise.resolve()
            .then(() => {
                global.init();
                audioPlayer.init();
                playlist.loadPlaylists();
                navigation.setItemCounts();
                return Promise.all([nav.showNewEpisodes(), nav.initLocalization()]);
            })
            .then(() => {
                startBackgroundFeedRefresh();
            })
            .catch((error) => {
                console.error(error);
            })
            .finally(() => {
                document.documentElement.style.visibility = 'visible';
            });
    }, 0);
});


/**
 * Menu trigger from main to renderer process
 */
contextBridge.exposeInMainWorld('electronAPI', {
    onTriggerMenu: (callback) => ipcRenderer.on('trigger-menu', (callback))
});


/**
 * IPCs to handle actions on the left side navigation
 */
contextBridge.exposeInMainWorld('navAPI', {
    clickSearch: () => global.focusTextField('search-input'),
    searchInput: (value, key) => search.search(value, key),
    newListInput: (value, key) => playlist.createPlaylist(value, key),
    newListButtonInput: () => playlist.onPlaylistButtonClicked(),
    clickEpisodes: () => {
        nav.selectMenuItem('menu-episodes');
        nav.showNewEpisodes();
    },
    clickFavorites: () => {
        nav.selectMenuItem('menu-favorites');
        nav.showFavorites();
    },
    clickPodcast: (element) => feed.showAllEpisodes(element),
    clickHistory: () => {
        nav.selectMenuItem('menu-history');
        nav.showHistory();
    },
    clickStatistics: () => {
        nav.selectMenuItem('menu-statistics');
        nav.showStatistics();
    },
    clickRefresh: () => feed.readFeeds(),
    clickNewList: () => global.focusTextField('new_list-input'),
    toggleSidebar: (propertyName) => sidebar.toggle(global.getPreference(propertyName)),
    hideSidebar: () => sidebar.hide(),
    showSidebar: () => sidebar.show(),
    loseFocus: (element) => navigation.clearRenameFocus(element),
    subscribePodcast: async (self, artists, collection, artwork30, artwork60, artwork100, feedUrl, collectionId) => {
        const resolvedFeedUrl = normalizeFeedUrl(feedUrl) || await resolveFeedUrlFromCollectionId(collectionId);
        favorite.setFavorite(self, artists, collection, artwork30, artwork60, artwork100, resolvedFeedUrl);
    },
    unsubscribePodcast: (self) => entries.unsubscribeListElement(self)
});

async function resolveFeedUrlFromCollectionId(collectionId) {
    if (!collectionId || collectionId === 'undefined' || collectionId === 'null') {
        return '';
    }

    try {
        const itunesApi = new ITunesSearchApi();
        const lookupData = await request.requestPodcastFeed(itunesApi.lookup(collectionId), true);
        const resolvedItem = lookupData && Array.isArray(lookupData.results)
            ? lookupData.results.find((item) => normalizeFeedUrl(item.feedUrl))
            : null;

        if (resolvedItem) {
            return normalizeFeedUrl(resolvedItem.feedUrl);
        }

        const applePageUrl = lookupData && Array.isArray(lookupData.results)
            ? normalizeFeedUrl(lookupData.results[0]?.collectionViewUrl || lookupData.results[0]?.trackViewUrl)
            : '';

        if (!applePageUrl) {
            return '';
        }

        const applePageHtml = await request.requestPodcastFeed(applePageUrl, true);
        const htmlFeedUrl = extractFeedUrlFromApplePage(applePageHtml);

        return htmlFeedUrl;
    } catch (error) {
        console.error(error);
        return '';
    }
}

function normalizeFeedUrl(value) {
    if (typeof value !== 'string') {
        return '';
    }

    const trimmedValue = value.trim();

    if (trimmedValue === '' || trimmedValue === 'undefined' || trimmedValue === 'null') {
        return '';
    }

    return trimmedValue;
}

function extractFeedUrlFromApplePage(html) {
    if (typeof html !== 'string' || html.trim() === '') {
        return '';
    }

    const patterns = [
        /["']feedUrl["']\s*:\s*["'](https?:\/\/[^"']+)["']/i,
        /data-feed-url=["'](https?:\/\/[^"']+)["']/i,
        /["']feedURL["']\s*:\s*["'](https?:\/\/[^"']+)["']/i
    ];

    for (let i = 0; i < patterns.length; i++) {
        const match = html.match(patterns[i]);

        if (match && match[1]) {
            return normalizeFeedUrl(match[1]);
        }
    }

    return '';
}


/**
 * IPCs for color scheme handling
 */
contextBridge.exposeInMainWorld('colorAPI', {
    system: () => darkMode.toggleDarkMode('systemmode'),
    light: () => darkMode.toggleDarkMode('lightmode'),
    dark: () => darkMode.toggleDarkMode('darkmode')
});


/**
 * IPCs to handle playlist actions
 */
contextBridge.exposeInMainWorld('playlistAPI', {
    clickItem: (self) => playlist.showPlaylistContent(self),
    dblclickItem: (self) => playlist.enableRename(self),
    rename: (element, key) => playlist.renamePlaylist(element, key),
    removeEpisode: (element) => playlist.removeEpisode(element),
    delete: (element) => navigation.deletePlaylist(element)
});

/**
 * Receive context-menu command back from main process
 * For the playlist.
 */
ipcRenderer.on('ctx-playlist-command', (e, cmd, targetId) => {
    let target = document.getElementById(targetId);
    switch (cmd) {
        case 'ctx-cmd-rename': playlist.enableRename(target); break;
        case 'ctx-cmd-delete': navigation.deletePlaylist(target); break;
        default: break;
    }
});

/**
 * Receive context-menu command back from main process
 * For the podcast settings.
 */
ipcRenderer.on('ctx-podcast-command', (e, cmd, podcastName, playlistName, feedUrl) => {
    switch (cmd) {
        case 'ctx-cmd-add':
            feed.addToPlaylist(podcastName, playlistName);
            playlist.showPlaylistContent(document.getElementById('playlist-' + playlistName.toLowerCase().replaceAll(' ', '-')));
            break;
        case 'ctx-cmd-push':
            global.setIsAddedToInbox(feedUrl, !global.isAddedToInbox(feedUrl));
            nav.selectMenuItem('menu-favorites');
            nav.showFavorites();
            break;
        case 'ctx-cmd-unsubscribe':
            if (podcastName !== null && podcastName !== undefined) {
                entries.unsubscribeContextMenu(podcastName, feedUrl);
            }
            break;
        default: break;
    }
});

/**
 * Receive context-menu command back from main process.
 * For episode playlist selection.
 */
ipcRenderer.on('ctx-episode-command', (e, cmd, episodeJson, playlistName) => {
    switch (cmd) {
        case 'ctx-cmd-add':
            navigation.addEpisodeToPlaylist(playlistName, JSON.parse(episodeJson));
            playlist.showPlaylistContent(document.getElementById('playlist-' + playlistName.toLowerCase().replaceAll(' ', '-')));
            break;
        default: break;
    }
});


/**
 * IPCs to handle episode actions
 */
contextBridge.exposeInMainWorld('episodeAPI', {
    add: (self) => feed.addToEpisodes(self),
    delete: (self, parentLevel) => entries.deleteEntryWithIcon(self, parentLevel)
});


/**
 * IPCs to handle audio player actions
 */
contextBridge.exposeInMainWorld('audioAPI', {
    clickReply: () => audioPlayer.playReply(),
    clickPlayPause: () => audioPlayer.togglePlayPauseButton(),
    clickForward: () => audioPlayer.playForward(),
    clickVolumeToggle: () => audioPlayer.volumeToggle(),
    clickVolume: (self) => audioPlayer.setVolume(self),
    clickVolumeUp: () => audioPlayer.increaseVolume(0.05),
    clickVolumeDown: () => audioPlayer.decreaseVolume(0.05),
    clickSpeedDown: () => audioPlayer.speedDown(),
    clickSpeedUp: () => audioPlayer.speedUp(),
    clickEpisode: (self) => audioPlayer.playNow(self)
});

/**
 * IPCs to handle ompl actions
 */
contextBridge.exposeInMainWorld('opmlAPI', {
    import: (filePath) => opml.import(filePath),
    export: (filePath) => opml.export(filePath)
});

/**
 * NOTE: Used for further implementations
 */
contextBridge.exposeInMainWorld('myAPI', {
    setTitle: (title) => {
        console.log('settitle');
        return { title: title };
    },
    theme: () => {
        if (global.getPreference('darkmode', false) === true) {
            return 'dark';
        }

        if (global.getPreference('lightmode', false) === true) {
            return 'light';
        }

        return 'system';
    },
    lang: () => ipcRenderer.invoke('lang'),
    toggle: () => ipcRenderer.invoke('dark-mode:toggle'),
    sysLanguage : () => ipcRenderer.invoke('sys-language')
});

contextBridge.exposeInMainWorld('backendAPI', {
    toggleProperty: (propertyName) => {
        const value = global.getPreference(propertyName);
        const nextValue = value === undefined ? true : !value;

        // set to true if value is undefined, otherwise use the opposite of the current value
        global.setPreference(propertyName, nextValue);

        if (propertyName === 'tray_enabled') {
            ipcRenderer.send('tray-enabled-changed');
        }
    }
});
