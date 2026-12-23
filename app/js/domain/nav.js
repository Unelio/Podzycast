'use strict';

const fs = require('fs');
const { ipcRenderer } = require('electron');
const CContentHelper = require('../helper/content');
const CPlayer = require('../helper/player');
const global = require('../helper/helper_global');
const navigation = require('../helper/helper_navigation');
const entries = require('../helper/helper_entries');
const listItem = require('../interface/list_item');
const mainBody = require('../interface/main_body');
const { brokenLinkIcon, favorite } = require('../interface/icons');
const { handleDragStart } = require('./drag_handler');
const request = require('./request');
const { createFeedParser } = require('./feed-parser-renderer');

const helper = new CContentHelper();
const player = new CPlayer();
let missingPublishedHydrationPromise = null;


function initLocalization() {
    return ipcRenderer.invoke('sys-language').then((translations) => {
        const translate = (phrase) => translations[phrase] === undefined ? phrase : translations[phrase];

        translateByClass('new-episodes', translate('New Episodes'));
        translateByClass('favorites', translate('Favorites'));
        translateByClass('history', translate('History'));
        translateByClass('playlists', translate('Playlists'));
        translateByClass('refresh', translate('Refresh'));
        translateByClass('statistics', translate('Statistics'));
        document.getElementsByName('search')[0].placeholder = translate('Search');
        document.getElementsByName('new_list')[0].placeholder = translate('New List');
        document.getElementById('content-right-player-title').innerText = translate('No episode selected');
    });
}
module.exports.initLocalization = initLocalization;

function translateByClass(className, value) {
    let els = document.getElementsByClassName(className);

    Array.prototype.forEach.call(els, function (el) {
        el.innerHTML = value;
    });
}

function loadPodcastArtworkMap() {
    const podcastArtworkByName = new Map();

    if (fs.existsSync(global.saveFilePath) && fs.readFileSync(global.saveFilePath, 'utf-8') !== '') {
        const podcasts = JSON.parse(fs.readFileSync(global.saveFilePath, 'utf-8'));

        for (let i = 0; i < podcasts.length; i++) {
            podcastArtworkByName.set(podcasts[i].collectionName, {
                artworkUrl60: podcasts[i].artworkUrl60,
                artworkUrl100: podcasts[i].artworkUrl100
            });
        }
    }

    return podcastArtworkByName;
}

function selectMenuItem(_MenuId) {
    let MenuItem = document.getElementById(_MenuId);

    global.clearTextField(document.getElementById('search-input'));
    global.clearTextField(document.getElementById('new_list-input'));

    global.loseFocusTextField('search-input');
    global.loseFocusTextField('new_list-input');

    navigation.clearPlaylists();
    navigation.clearMenuSelection();

    MenuItem.classList.add('selected');

    helper.setHeader(MenuItem.getElementsByTagName('span')[0].innerHTML);
}
module.exports.selectMenuItem = selectMenuItem;

async function showNewEpisodes() {
    helper.clearContent();
    navigation.setHeaderViewAction();
    global.pruneNewEpisodesFile();

    const addToPlaylistTitle = await ipcRenderer.invoke('i18n', 'Add to playlist');
    const deleteTitle = await ipcRenderer.invoke('i18n', 'Delete');

    if (fs.existsSync(global.newEpisodesSaveFilePath) && fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8') !== '') {
        let JsonContent = JSON.parse(fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8'));
        const filteredContent = JsonContent.filter((episode) => global.isPlayableEpisodeDuration(episode.duration));

        if (filteredContent.length !== JsonContent.length) {
            JsonContent = filteredContent;
            fs.writeFileSync(global.newEpisodesSaveFilePath, JSON.stringify(JsonContent, null, 2));
            navigation.setItemCounts();
        }

        JsonContent = JsonContent.slice().sort((left, right) => {
            const publishedDiff = getPublishedTimestamp(right) - getPublishedTimestamp(left);

            if (publishedDiff !== 0) {
                return publishedDiff;
            }

            return (right.episodeTitle || '').localeCompare(left.episodeTitle || '');
        });
        let List = document.getElementById('list');
        let Fragment = document.createDocumentFragment();
        let PodcastArtworkByName = loadPodcastArtworkMap();

        navigation.setGridLayout(List, false);

        for (let i = 0; i < JsonContent.length; i++) {
            let Artwork = null;
            const PodcastInfo = PodcastArtworkByName.get(JsonContent[i].channelName);
            const episodeTitle = global.sanitizeString(JsonContent[i].episodeTitle);
            const channelName = global.sanitizeString(JsonContent[i].channelName);

            if (PodcastInfo !== undefined) {
                Artwork = PodcastInfo.artworkUrl60;
            }

            if (PodcastInfo !== undefined && PodcastInfo.artworkUrl100 !== undefined && PodcastInfo.artworkUrl100 !== 'undefined') {
                Artwork = PodcastInfo.artworkUrl100;
            }

            listItem.rememberPodcastArtwork(channelName, Artwork);

            const JsonData = [
                {
                    'artwork': JsonContent[i].artworkUrl || Artwork,
                    'name': episodeTitle,
                    'channel': channelName,
                    'published': formatEpisodePublishedDate(JsonContent[i]),
                    'rawPublished': JsonContent[i].published,
                    'description': global.sanitizeString(JsonContent[i].episodeDescription),
                    'duration': global.sanitizeString(global.normalizeEpisodeDuration(JsonContent[i].duration) || global.normalizeEpisodeDuration(JsonContent[i].episodeLength) || '-'),
                    'rawDuration': JsonContent[i].duration,
                    'progress': JsonContent[i].progress,
                    'type': JsonContent[i].episodeType,
                    'url': JsonContent[i].episodeUrl,
                    'length': JsonContent[i].episodeLength,
                    'episodeImagekUrl': JsonContent[i].episodeImage,
                    'addTitle': addToPlaylistTitle,
                    'deleteTitle': deleteTitle,
                    'selected': (player.isPlaying(JsonContent[i].episodeUrl)) ? 'select-episode' : ''
                }
            ];

            Fragment.append(listItem.renderNewEpisodeItem(JsonData));
        }

        List.append(Fragment);

        scheduleMissingPublishedDatesHydration(JsonContent);
    }
}
module.exports.showNewEpisodes = showNewEpisodes;

async function appendNewEpisodes(newEpisodes) {
    if (!isNewEpisodesViewSelected() || !Array.isArray(newEpisodes) || newEpisodes.length === 0) {
        return;
    }

    const addToPlaylistTitle = await ipcRenderer.invoke('i18n', 'Add to playlist');
    const deleteTitle = await ipcRenderer.invoke('i18n', 'Delete');

    const list = document.getElementById('list');
    if (list === null) {
        return;
    }

    const podcastArtworkByName = loadPodcastArtworkMap();
    const fragment = document.createDocumentFragment();

    newEpisodes
        .slice()
        .sort((left, right) => {
            const publishedDiff = getPublishedTimestamp(right) - getPublishedTimestamp(left);

            if (publishedDiff !== 0) {
                return publishedDiff;
            }

            return (right.episodeTitle || '').localeCompare(left.episodeTitle || '');
        })
        .forEach((episode) => {
            let artwork = null;
            const podcastInfo = podcastArtworkByName.get(episode.channelName);
            const episodeTitle = global.sanitizeString(episode.episodeTitle);
            const channelName = global.sanitizeString(episode.channelName);

            if (podcastInfo !== undefined) {
                artwork = podcastInfo.artworkUrl60;
            }

            if (podcastInfo !== undefined && podcastInfo.artworkUrl100 !== undefined && podcastInfo.artworkUrl100 !== 'undefined') {
                artwork = podcastInfo.artworkUrl100;
            }

            listItem.rememberPodcastArtwork(channelName, artwork);

            const jsonData = [
                {
                    'artwork': episode.artworkUrl || artwork,
                    'name': episodeTitle,
                    'channel': channelName,
                    'published': formatEpisodePublishedDate(episode),
                    'rawPublished': episode.published,
                    'description': global.sanitizeString(episode.episodeDescription),
                    'duration': global.sanitizeString(global.normalizeEpisodeDuration(episode.duration) || global.normalizeEpisodeDuration(episode.episodeLength) || '-'),
                    'rawDuration': episode.duration,
                    'progress': episode.progress,
                    'type': episode.episodeType,
                    'url': episode.episodeUrl,
                    'length': episode.episodeLength,
                    'episodeImagekUrl': episode.episodeImage,
                    'addTitle': addToPlaylistTitle,
                    'deleteTitle': deleteTitle,
                    'selected': (player.isPlaying(episode.episodeUrl)) ? 'select-episode' : ''
                }
            ];

            fragment.append(listItem.renderNewEpisodeItem(jsonData));
        });

    list.insertBefore(fragment, list.firstChild);
}
module.exports.appendNewEpisodes = appendNewEpisodes;

function scheduleMissingPublishedDatesHydration(jsonContent) {
    if (missingPublishedHydrationPromise !== null) {
        return;
    }

    missingPublishedHydrationPromise = hydrateMissingPublishedDates(jsonContent)
        .then((hasChanges) => {
            if (hasChanges && isNewEpisodesViewSelected()) {
                refreshDisplayedPublishedDates(jsonContent);
            }
        })
        .catch((error) => {
            console.error(error);
        })
        .finally(() => {
            missingPublishedHydrationPromise = null;
        });
}

async function hydrateMissingPublishedDates(jsonContent) {
    const feedUrlByChannelName = loadPodcastFeedUrlMap();
    const channelsToHydrate = new Set();

    for (let i = 0; i < jsonContent.length; i++) {
        if (getPublishedTimestamp(jsonContent[i]) === 0 && feedUrlByChannelName.has(jsonContent[i].channelName)) {
            channelsToHydrate.add(jsonContent[i].channelName);
        }
    }

    if (channelsToHydrate.size === 0) {
        return;
    }

    const feedCache = new Map();

    const parser = createFeedParser();
    try {
        let first = true;
        for (const channelName of channelsToHydrate) {
            const feedUrl = feedUrlByChannelName.get(channelName);
            if (!feedUrl) continue;
            if (!first) await new Promise((resolve) => setTimeout(resolve, 75));
            first = false;
            try {
                const podcastFeed = await request.requestPodcastFeed(feedUrl, false, undefined, { parse: parser.parse, timeout: 30000 });
                feedCache.set(channelName, podcastFeed.items || []);
            } catch (error) {
                console.error(error);
            }
        }
    } finally {
        await parser.close();
    }

    let hasChanges = false;

    for (let i = 0; i < jsonContent.length; i++) {
        const episode = jsonContent[i];

        if (getPublishedTimestamp(episode) !== 0) {
            continue;
        }

        const feedItems = feedCache.get(episode.channelName);

        if (!feedItems || feedItems.length === 0) {
            continue;
        }

        const matchedEpisode = feedItems.find((item) => global.normalizeEpisodeUrl(item.url) === global.normalizeEpisodeUrl(episode.episodeUrl) || item.title === episode.episodeTitle);

        if (matchedEpisode !== undefined && matchedEpisode.published !== undefined && matchedEpisode.published !== null) {
            episode.published = matchedEpisode.published;
            hasChanges = true;
        }
    }

    if (hasChanges) {
        const savedContent = fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8');
        const currentEpisodes = savedContent === '' ? [] : JSON.parse(savedContent);
        const hydratedDates = new Map(jsonContent
            .map((episode) => [global.normalizeEpisodeUrl(episode.episodeUrl), episode.published])
            .filter(([url]) => url !== ''));
        currentEpisodes.forEach((episode) => {
            const published = hydratedDates.get(global.normalizeEpisodeUrl(episode.episodeUrl));
            if (getPublishedTimestamp(episode) === 0 && published) episode.published = published;
        });
        fs.writeFileSync(global.newEpisodesSaveFilePath, JSON.stringify(currentEpisodes, null, 2));
    }

    return hasChanges;
}

function refreshDisplayedPublishedDates(jsonContent) {
    const list = document.getElementById('list');

    if (list === null) {
        return;
    }

    const listItemsByUrl = new Map();

    Array.prototype.forEach.call(list.querySelectorAll('li[url]'), (listItemElement) => {
        listItemsByUrl.set(global.normalizeEpisodeUrl(listItemElement.getAttribute('url')), listItemElement);
    });

    for (let i = 0; i < jsonContent.length; i++) {
        const episode = jsonContent[i];
        const episodeUrl = global.normalizeEpisodeUrl(episode.episodeUrl);

        if (episodeUrl === '' || getPublishedTimestamp(episode) === 0 || !listItemsByUrl.has(episodeUrl)) {
            continue;
        }

        const listItemElement = listItemsByUrl.get(episodeUrl);
        const publishedValue = String(episode.published);

        if (listItemElement.getAttribute('published') === publishedValue) {
            continue;
        }

        const publishedLabel = listItemElement.querySelector('.bi-calendar-event')?.nextElementSibling;

        listItemElement.setAttribute('published', publishedValue);

        if (publishedLabel !== null && publishedLabel !== undefined) {
            publishedLabel.innerHTML = formatEpisodePublishedDate(episode);
        }
    }
}

function isNewEpisodesViewSelected() {
    const menuItem = document.getElementById('menu-episodes');
    return menuItem !== null && menuItem.classList.contains('selected');
}

function loadPodcastFeedUrlMap() {
    const feedUrlByChannelName = new Map();

    if (!fs.existsSync(global.saveFilePath) || fs.readFileSync(global.saveFilePath, 'utf-8') === '') {
        return feedUrlByChannelName;
    }

    const podcasts = JSON.parse(fs.readFileSync(global.saveFilePath, 'utf-8'));

    for (let i = 0; i < podcasts.length; i++) {
        feedUrlByChannelName.set(podcasts[i].collectionName, podcasts[i].feedUrl);
    }

    return feedUrlByChannelName;
}

function getPublishedTimestamp(episode) {
    const publishedValue = getEpisodePublishedValue(episode);

    if (publishedValue === null) {
        return 0;
    }

    const timestamp = new Date(publishedValue).getTime();
    return Number.isNaN(timestamp) ? 0 : timestamp;
}

function getEpisodePublishedValue(episode) {
    if (episode === undefined || episode === null) {
        return null;
    }

    if (episode.published !== undefined && episode.published !== null) {
        return episode.published;
    }

    if (episode.episodeUrl === undefined || episode.episodeUrl === null) {
        return null;
    }

    try {
        const url = new URL(episode.episodeUrl);
        const candidate = url.searchParams.get('episode_published_at') || url.searchParams.get('_') || url.searchParams.get('published') || url.searchParams.get('date');

        if (candidate === null) {
            return null;
        }

        if (/^\d+$/.test(candidate)) {
            const numericValue = Number(candidate);
            return (numericValue < 1000000000000) ? numericValue * 1000 : numericValue;
        }

        return candidate;
    } catch (error) {
        return null;
    }
}

function formatEpisodePublishedDate(episode) {
    const timestamp = getPublishedTimestamp(episode);

    if (timestamp === 0) {
        return '';
    }

    return new Date(timestamp).toLocaleString('fr-FR');
}

function showFavorites() {
    helper.clearContent();
    navigation.setHeaderViewAction();

    if (fs.existsSync(global.saveFilePath) && fs.readFileSync(global.saveFilePath, 'utf-8') !== '') {
        let JsonContent = JSON.parse(fs.readFileSync(global.saveFilePath, 'utf-8'));
        JsonContent = entries.sortByName(JsonContent);
        let List = document.getElementById('list');
        let Fragment = document.createDocumentFragment();

        navigation.setGridLayout(List, true);

        for (let i = 0; i < JsonContent.length; i++) {
            let Artwork = JsonContent[i].artworkUrl60;

            if (JsonContent[i].artworkUrl100 !== undefined && JsonContent[i].artworkUrl100 !== 'undefined') {
                Artwork = JsonContent[i].artworkUrl100;
            }

            let ListElement = entries.getPodcastElement('podcast-entry', Artwork, null, JsonContent[i].collectionName, favorite);

            ListElement.setAttribute('draggable', true);
            ListElement.addEventListener('dragstart', handleDragStart, false);

            let HeaderElement = ListElement.getElementsByClassName('podcast-entry-header')[0];

            HeaderElement.getElementsByTagName('img')[0].setAttribute('draggable', false);
            HeaderElement.setAttribute('feedUrl', JsonContent[i].feedUrl);
            HeaderElement.setAttribute('onclick', 'window.navAPI.clickPodcast(this)');

            // Display feedUrlStatus indicator
            if (JsonContent[i].feedUrlStatus) {
                if (JsonContent[i].feedUrlStatus >= 400) {
                    let brokenLinkIconElement = document.createElement('span');
                    brokenLinkIconElement.innerHTML = brokenLinkIcon;
                    brokenLinkIconElement.classList.add('icon-link-broken-wrapper', 'alert', 'alert-danger');
                    brokenLinkIconElement.setAttribute('title', 'Podcast feed URL is broken.');

                    HeaderElement.append(brokenLinkIconElement);

                    // Display broken URL icon
                    if (HeaderElement.classList && !HeaderElement.classList.contains('podcast-feed-url-broken')) {
                        HeaderElement.classList.add('podcast-feed-url-broken');
                    }

                    if (HeaderElement.classList && HeaderElement.classList.contains('podcast-feed-url-working')) {
                        HeaderElement.classList.remove('podcast-feed-url-working');
                    }
                } else {
                    // Display checked/working icon
                    if (HeaderElement.classList && !HeaderElement.classList.contains('podcast-feed-url-working')) {
                        HeaderElement.classList.add('podcast-feed-url-working');
                    }

                    if (HeaderElement.classList && HeaderElement.classList.contains('podcast-feed-url-broken')) {
                        HeaderElement.classList.remove('podcast-feed-url-broken');
                    }
                }
            }

            Fragment.append(ListElement);
        }

        List.append(Fragment);
    }
}
module.exports.showFavorites = showFavorites;

async function showHistory() {
    helper.clearContent();
    navigation.setHeaderViewAction();

    const clearHistoryTitle = await ipcRenderer.invoke('i18n', 'Clear History');

    if (global.fileExistsAndIsNotEmpty(global.archivedFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(global.archivedFilePath, 'utf-8'));
        let List = document.getElementById('list');
        let Fragment = document.createDocumentFragment();
        let PodcastArtworkByName = loadPodcastArtworkMap();

        navigation.setGridLayout(List, false);

        document.getElementById('content-right-header-actions').innerHTML = '<button id="clear-history-button" type="button"></button>';
        let ClearButton = document.getElementById('clear-history-button');
        ClearButton.title = clearHistoryTitle;
        ClearButton.innerHTML = '<i class="bi bi-trash3"></i>';
        ClearButton.className = 'm-3 px-3 rounded-3 fw-light btn btn-outline-danger';
        ClearButton.onclick = () => {
            entries.clearHistory();
            showHistory();
        };

        /**
         * NOTE: Show just the last 100 entries in History
         * TODO: The can be loaded after user interaction
         */

        let Count = ((JsonContent.length <= 100) ? JsonContent.length : 100);

        for (let i = JsonContent.length - 1; i >= JsonContent.length - Count; i--) {
            let ChannelName = JsonContent[i].channelName;
            let EpisodeTitle = JsonContent[i].episodeTitle;
            let EpisodeArtwork = normalizeArtworkValue(JsonContent[i].episodeImage || JsonContent[i].episodeImagekUrl);
            let Artwork = null;
            const PodcastInfo = PodcastArtworkByName.get(ChannelName);

            if (PodcastInfo !== undefined) {
                Artwork = PodcastInfo.artworkUrl60;

                if (PodcastInfo.artworkUrl100 !== undefined && PodcastInfo.artworkUrl100 !== 'undefined') {
                    Artwork = PodcastInfo.artworkUrl100;
                }
            }

            if (EpisodeArtwork !== null || Artwork !== null) {
                let DateTime = new Date(JsonContent[i].date);
                let ListElement = listItem.buildListItem(new listItem.cListElement (
                    [
                        listItem.getImagePart(EpisodeArtwork || Artwork, Artwork),
                        listItem.getBoldTextPart(EpisodeTitle),
                        listItem.getSubTextPart(DateTime.toLocaleString())
                    ],
                    '5em 3fr 1fr'
                ), listItem.eLayout.row);

                Fragment.append(ListElement);
            }
        }

        List.insertBefore(Fragment, List.childNodes[0]);
    }
}
module.exports.showHistory = showHistory;

function normalizeArtworkValue(value) {
    if (typeof value !== 'string') {
        return null;
    }

    const trimmedValue = value.trim();

    if (trimmedValue === '' || trimmedValue === 'undefined' || trimmedValue === 'null') {
        return null;
    }

    return trimmedValue;
}

async function showStatistics() {
    helper.clearContent();
    navigation.setHeaderViewAction();

    let List = document.getElementById('list');
    const statisticsPath = global.statisticsFilePath;
    let statisticsContent = null;

    navigation.setGridLayout(List, false);

    if (global.fileExistsAndIsNotEmpty(statisticsPath)) {
        statisticsContent = JSON.parse(fs.readFileSync(statisticsPath, 'utf-8'));
    } else {
        statisticsContent = global.getStatisticsContent();
    }

    const statisticsRows = await Promise.all([
        ['statistics-header', 'Podcasts', null],
        ['statistics-entry', 'Subscribed podcasts', statisticsContent.subscribedPodcastsCount || 0],
        ['statistics-entry', 'Podcasts with listening time', statisticsContent.podcastsWithListeningTime || 0],
        ['statistics-entry', 'Never listened podcasts', statisticsContent.neverListenedPodcastsCount || 0],
        ['statistics-header', 'Listening', null],
        ['statistics-entry', 'Total listening time', global.formatListeningDuration(statisticsContent.totalListeningSeconds || 0)],
        ['statistics-entry', 'Average listening time per podcast', global.formatListeningDuration(statisticsContent.averageListeningSecondsPerPodcast || 0)],
        ['statistics-entry', 'Most listened podcast', formatPodcastListeningEntry(statisticsContent.mostListenedPodcast)],
        ['statistics-entry', 'Least listened podcast', formatPodcastListeningEntry(statisticsContent.leastListenedPodcast)],
        ['statistics-entry', 'Completed episodes', statisticsContent.completedEpisodesCount || 0],
        ['statistics-header', 'Library', null],
        ['statistics-entry', 'Playlists', statisticsContent.playlistsCount || 0]
    ].map(async ([elementClass, title, value]) => [
        elementClass,
        await ipcRenderer.invoke('i18n', title),
        await value
    ]));

    statisticsRows.forEach(([elementClass, title, value]) => {
        List.append(entries.getStatisticsElement(elementClass, title, value));
    });
}
module.exports.showStatistics = showStatistics;

function formatPodcastListeningEntry(podcastListeningEntry) {
    if (podcastListeningEntry === null || podcastListeningEntry === undefined || podcastListeningEntry.channelName === 'None') {
        return ipcRenderer.invoke('i18n', 'None');
    }

    return podcastListeningEntry.channelName + ' (' + global.formatListeningDuration(podcastListeningEntry.listeningSeconds || 0) + ')';
}
