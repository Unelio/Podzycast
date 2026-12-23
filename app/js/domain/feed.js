'use strict';

const fs = require('fs');
const { ipcRenderer } = require('electron');
const { Episode } = require('../classes/episode');
let CContentHelper = require('../helper/content');
let CPlayer = require('../helper/player');
const global = require('../helper/helper_global');
const navigation = require('../helper/helper_navigation');
const request = require('./request');
const { createFeedParser } = require('./feed-parser-renderer');
const listItem = require('../interface/list_item');
const { infoIcon, addEpisodeIcon } = require('../interface/icons');

let helper = new CContentHelper();
let player = new CPlayer();
const FEED_DISPLAY_LIMIT = 50;
const REFRESH_PAUSE_MS = 75;
const REFRESH_REQUEST_TIMEOUT_MS = 30000;
const FEED_REFRESH_INTERVAL = 60 * 60 * 1000;
const LAST_FEED_REFRESH = 'last_feed_refresh';
let activeFeedRefresh = null;

/**
 * Read all saved feeds and save latest episodes if applicable.
 * @public
 * @returns {Promise<Array>} Newly saved episodes.
 */
function readFeeds() {
    if (activeFeedRefresh !== null) {
        return activeFeedRefresh;
    }

    activeFeedRefresh = performFeedRefresh().finally(() => {
        activeFeedRefresh = null;
    });
    return activeFeedRefresh;
}
module.exports.readFeeds = readFeeds;

function readFeedsIfDue() {
    if (activeFeedRefresh !== null) {
        return activeFeedRefresh;
    }

    const lastRefresh = global.getPreference(LAST_FEED_REFRESH);
    const elapsed = Date.now() - lastRefresh;

    if (typeof lastRefresh === 'number' && Number.isFinite(lastRefresh) && lastRefresh > 0 &&
        elapsed >= 0 && elapsed < FEED_REFRESH_INTERVAL) {
        return Promise.resolve([]);
    }

    return readFeeds();
}
module.exports.readFeedsIfDue = readFeedsIfDue;

async function performFeedRefresh() {
    // TODO: Save a file for each podcast including all episodes

    // Add animation to notify the user about fetching new episodes
    document.querySelector('#menu-refresh i').classList.add('is-refreshing');

    const stopRefreshing = () => {
        const refreshIcon = document.querySelector('#menu-refresh i');

        if (refreshIcon !== null) {
            refreshIcon.classList.remove('is-refreshing');
        }
    };

    try {
        const savedFeeds = fs.readFileSync(global.saveFilePath, 'utf-8');

        if (savedFeeds === '') {
            return [];
        }

        let JsonContent = JSON.parse(savedFeeds);

        const pendingEpisodes = [];
        const recentEpisodeUpdates = new Map();
        const durationUpdates = new Map();
        let feedTasks = [];
        let parser;
        let refreshFailed = false;
        for (let i = 0; i < JsonContent.length; i++) {
            // Do not query episodes if user does not want them in their inbox
            if (!JsonContent[i].addToInbox) {
                continue;
            }
            const feedUrl = JsonContent[i].feedUrl;

            feedTasks.push(() => request
                .requestPodcastFeed(feedUrl, false, undefined, { parse: parser.parse, timeout: REFRESH_REQUEST_TIMEOUT_MS })
                .then(async (result) => {
                    await saveLatestEpisodeJson(result, pendingEpisodes, recentEpisodeUpdates, durationUpdates, JsonContent[i]);
                })
                .catch((error) => {
                    refreshFailed = true;
                    console.error(error);
                }));
        }
        if (feedTasks.length > 0) {
            parser = createFeedParser();
            try {
                await processFeedsInBatches(feedTasks);
            } finally {
                await parser.close();
            }
        }
        const insertedEpisodes = flushSavedEpisodes(pendingEpisodes, durationUpdates);
        flushRecentEpisodeUpdates(recentEpisodeUpdates);
        global.pruneNewEpisodesFile();
        navigation.setItemCounts();

        if (feedTasks.length > 0 && !refreshFailed) {
            global.setPreference(LAST_FEED_REFRESH, Date.now());
        }

        return insertedEpisodes;
    } finally {
        stopRefreshing();
    }
}

async function processFeedsInBatches(feedTasks) {
    if (!Array.isArray(feedTasks) || feedTasks.length === 0) {
        return;
    }

    for (let i = 0; i < feedTasks.length; i++) {
        if (i > 0) {
            await new Promise((resolve) => setTimeout(resolve, REFRESH_PAUSE_MS));
        }
        await feedTasks[i]();
    }
}

/**
 * Loads window to show all podcast episodes for a given feed.
 * @public
 * @param {DOM_element} element HTML DOM element being selected
 */
function showAllEpisodes(element) {
    navigation.setGridLayout(document.getElementById('list'), false);

    helper.clearContent();
    navigation.setHeaderViewAction();

    const feedUrl = element.getAttribute('feedurl');
    const podcastName = global.getValueFromFile(global.saveFilePath, 'collectionName', 'feedUrl', feedUrl);

    appendSettingsSection(podcastName, feedUrl);

    request
        .requestPodcastFeed(feedUrl, false)
        .then((result) => {
            displayEpisodesInList(result, feedUrl);
        })
        .catch((error) => {
            console.log(error);
            let alert = document.createElement('div');
            alert.classList.add('alert', 'alert-danger', 'm-3');
            alert.innerHTML = '<i class="bi bi-wifi-off me-2"></i>Unable to fetch data! <b>' + error + '</b>';
            document.getElementById('list').appendChild(alert);
        });
}
module.exports.showAllEpisodes = showAllEpisodes;

function normalizeEpisodeAttribute(value) {
    if (value === undefined || value === null || value === 'undefined' || value === 'null') {
        return '';
    }

    return value;
}

/**
 * Podcast settings area at the top of the podcast detail view.
 * @param {string} _PodcastName
 * @param {*} _Feed
 */
function appendSettingsSection(_PodcastName, _Feed) {
    let RightContent = document.getElementById('list');

    let SettingsDiv = document.createElement('div');
    SettingsDiv.classList.add('settings');

    let PodcastImage = document.createElement('img');
    PodcastImage.classList.add('settings-image');

    let podcastName = document.createElement('div');
    podcastName.classList.add('settings-header', 'placeholder-glow');
    podcastName.innerHTML = '<span class="placeholder placeholder-lg col-6"></span>';

    let EpisodeCount = document.createElement('div');
    EpisodeCount.classList.add('settings-count', 'placeholder-glow');
    EpisodeCount.innerHTML = '<span class="settings-count-label"></span> <span class="settings-count-value"></span>';

    let MoreElement = document.createElement('div');
    MoreElement.innerHTML = '<i class="bi bi-three-dots"></i>';
    MoreElement.classList.add('settings-unsubscribe', 'btn', 'btn-secondary');

    // NOTE: set context menu
    setPodcastSettingsMenu(MoreElement, _PodcastName, _Feed);

    // NOTE: build layout
    SettingsDiv.append(PodcastImage);
    SettingsDiv.append(podcastName);
    SettingsDiv.append(EpisodeCount);
    SettingsDiv.append(MoreElement);

    RightContent.append(SettingsDiv);
}

/**
 * Podcast-Feed detail page (three-dot)-"more"-button
 * @param {*} _Element
 * @param {*} _PodcastName
 * @param {*} _Feed
 */
function setPodcastSettingsMenu(_Element, _PodcastName, _Feed) {
    const PlaylistMenu = [];

    if (fs.existsSync(global.playlistFilePath) && fs.readFileSync(global.playlistFilePath, 'utf-8') !== '') {
        let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            let IsInPlaylist = global.isAlreadyInPlaylist(JsonContent[i].playlistName, _PodcastName);

            PlaylistMenu.push({
                checked: IsInPlaylist,
                label: JsonContent[i].playlistName,
                type: 'checkbox'
            });
        }
    }

    _Element.addEventListener('click', (e) => {
        e.preventDefault();
        ipcRenderer.send('show-ctx-menu-podcast', _PodcastName, _Feed, JSON.stringify(PlaylistMenu));
    });
}

/**
 * Connect a podcast with playlist e.g. when you use the seetings menu in
 * the podcast detail view.
 * @param {string} _PodcastName
 * @param {string} _PlaylistName
 */
function addToPlaylist(_PodcastName, _PlaylistName) {
    let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

    for (let i = 0; i < JsonContent.length; i++) {
        if (_PlaylistName === JsonContent[i].playlistName) {
            let PodcastList = JsonContent[i].podcastList;
            let PodcastName = _PodcastName;

            if (global.isAlreadyInPlaylist(JsonContent[i].playlistName, PodcastName)) {
                for (let j = PodcastList.length - 1; j >= 0; j--) {
                    if (PodcastList[j] === PodcastName) {
                        PodcastList.splice(j, 1);
                    }
                }
            } else {
                PodcastList.push(PodcastName);
            }
            break;
        }
    }
    fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
}
module.exports.addToPlaylist = addToPlaylist;

/**
 * Displays all podcast episodes in list view.
 * @private
 * @param {JSON} podcastObject Podcast feed in JSON format.
 */
async function displayEpisodesInList(podcastObject, feedUrl) {
    const channelName = podcastObject.title;
    const artwork = normalizeEpisodeAttribute(podcastObject.image) ||
        normalizeEpisodeAttribute(global.getValueFromFile(global.saveFilePath, 'artworkUrl100', 'feedUrl', feedUrl)) ||
        normalizeEpisodeAttribute(global.getValueFromFile(global.saveFilePath, 'artworkUrl60', 'feedUrl', feedUrl));
    const addToPlaylistTitle = await ipcRenderer.invoke('i18n', 'Add to playlist');
    const doneTitle = await ipcRenderer.invoke('i18n', 'Done');
    const visibleEpisodes = podcastObject.items
        .filter((episode) => global.isPlayableEpisodeDuration(episode.duration_formatted || episode.duration))
        .slice(0, FEED_DISPLAY_LIMIT);

    listItem.setImageArtwork(document.getElementsByClassName('settings-image')[0], artwork, podcastObject.image);
    document.getElementsByClassName('settings-header')[0].innerHTML = global.sanitizeString(channelName);
    document.getElementsByClassName('settings-count-label')[0].innerHTML = await ipcRenderer.invoke('i18n', 'Episodes:');
    document.getElementsByClassName('settings-count-value')[0].innerHTML = visibleEpisodes.length;

    let list = document.getElementById('list');

    visibleEpisodes.forEach(episode => {
        let listElement = listItem.buildListItem(new listItem.cListElement(
            [
                listItem.getBoldTextPart(episode.title),
                //listItem.getSubTextPart(new Date(episode.published).toLocaleString()),
                listItem.getSubTextPart(
                    new Date(episode.published).toLocaleString("fr-FR")
                ),
                listItem.getSubTextPart(episode.duration_formatted),
                listItem.getFlagPart(doneTitle, 'white', '#4CAF50'),
                listItem.getDescriptionPart(infoIcon, episode.description),
                listItem.getIconButtonPart(addEpisodeIcon)
            ],
            '3fr 1fr 1fr 5em 5em 5em'
        ), listItem.eLayout.row);

        if (player.isPlaying(episode.url)) {
            listElement.classList.add('select-episode');
        }

        // NOTE: Set a episode item to "Done" if it is in the History file

        if (global.getValueFromFile(global.archivedFilePath, 'episodeUrl', 'episodeUrl', global.normalizeEpisodeUrl(episode.url)) === null) {
            listElement.replaceChild(listItem.getIconButtonPart(''), listElement.children[3]);
        }

        listElement.children[5].setAttribute('title', addToPlaylistTitle);

        listElement.setAttribute('channel', global.sanitizeString(channelName));
        listElement.setAttribute('title', global.sanitizeString(episode.title));
        listElement.setAttribute('type', episode.type);
        listElement.setAttribute('url', global.sanitizeString(episode.url));
        listElement.setAttribute('length', episode.duration_formatted);
        listElement.setAttribute('duration', episode.duration);
        listElement.setAttribute('description', global.sanitizeString(episode.description));
        listElement.setAttribute('artworkUrl', normalizeEpisodeAttribute(artwork));
        listElement.setAttribute('episodeImagekUrl', normalizeEpisodeAttribute(episode.itunes_image));
        listElement.setAttribute('published', normalizeEpisodeAttribute(episode.published));
        listElement.setAttribute('onclick', 'window.audioAPI.clickEpisode(this)');

        list.append(listElement);
    });
}

/**
 * Open the playlist chooser for an episode.
 * @public
 * @param {DOM_element} addEpisodeIconElement HTML DOM element used to add episode.
 */
function addToEpisodes(addEpisodeIconElement) {
    const episodeElement = addEpisodeIconElement.closest('li') || addEpisodeIconElement.parentElement.parentElement;

    if (episodeElement === null || episodeElement === undefined) {
        return;
    }

    const episode = {
        channelName: normalizeEpisodeAttribute(episodeElement.getAttribute('channel')),
        episodeTitle: normalizeEpisodeAttribute(episodeElement.getAttribute('title')),
        episodeDescription: normalizeEpisodeAttribute(episodeElement.getAttribute('description')),
        episodeLength: normalizeEpisodeAttribute(episodeElement.getAttribute('length')),
        episodeType: normalizeEpisodeAttribute(episodeElement.getAttribute('type')),
        episodeUrl: normalizeEpisodeAttribute(episodeElement.getAttribute('url')),
        episodeImage: normalizeEpisodeAttribute(episodeElement.getAttribute('episodeImagekUrl')),
        published: normalizeEpisodeAttribute(episodeElement.getAttribute('published')),
        duration: normalizeEpisodeAttribute(episodeElement.getAttribute('duration')),
        artworkUrl: normalizeEpisodeAttribute(episodeElement.getAttribute('artworkUrl'))
    };

    if (episode.episodeUrl === '' || episode.episodeTitle === '') {
        return;
    }
    const playlistMenu = [];

    if (fs.existsSync(global.playlistFilePath) && fs.readFileSync(global.playlistFilePath, 'utf-8') !== '') {
        const jsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

        for (let i = 0; i < jsonContent.length; i++) {
            playlistMenu.push({
                label: jsonContent[i].playlistName
            });
        }
    }

    if (playlistMenu.length === 0) {
        playlistMenu.push({
            enabled: false,
            label: 'None'
        });
    }

    ipcRenderer.send('show-ctx-menu-episode', JSON.stringify(episode), JSON.stringify(playlistMenu));
}
module.exports.addToEpisodes = addToEpisodes;

/**
 * Saves the latest episode of a podcast feed to the user's episode list.
 * @private
 * @param {JSON} content Podcast feed in JSON format
 */
async function saveLatestEpisodeJson(content, pendingEpisodes, recentEpisodeUpdates, durationUpdates, subscription) {
    // NOTE: Fetch the new episode only if it is not disabled in the podcast settings
    if (!global.isAddedToInbox(content.link))
        return;

    const storedRecentDate = global.getFeedRecentEpisodeDate(content.link);
    const latestDate = getLatestPublishedDate(content.items);

    for (let i = 0; i < content.items.length; i++) {
        if (i > 0 && i % 50 === 0) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        const item = content.items[i];

        if (storedRecentDate !== null && getPublishedTimestamp(item.published) <= getPublishedTimestamp(storedRecentDate)) {
            continue;
        }

        const resolvedDuration = await resolveEpisodeDuration(item);

        if (!global.isPlayableEpisodeDuration(resolvedDuration)) {
            continue;
        }

        if (item.url) {
            durationUpdates.set(item.url, resolvedDuration);
        }

        const episode = new Episode(
            content.title,
            item.title,
            item.description,
            resolvedDuration,
            item.type,
            item.link,
            item.itunes_image,
            resolvedDuration
        );
        const episodeJson = episode.toJSON();
        episodeJson.published = item.published;
        episodeJson.artworkUrl = normalizeEpisodeAttribute(content.image) ||
            normalizeEpisodeAttribute(subscription.artworkUrl100) || normalizeEpisodeAttribute(subscription.artworkUrl60);
        pendingEpisodes.push(episodeJson);
    }

    recentEpisodeUpdates.set(content.link, latestDate);
}

function getPublishedTimestamp(value) {
    if (value === undefined || value === null) {
        return 0;
    }

    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? 0 : timestamp;
}

function getLatestPublishedDate(items) {
    let latestDate = 0;

    for (let i = 0; i < items.length; i++) {
        const publishedTimestamp = getPublishedTimestamp(items[i].published);

        if (publishedTimestamp > latestDate) {
            latestDate = publishedTimestamp;
        }
    }

    return latestDate;
}

function normalizeNewEpisodes(jsonContent) {
    const playableEpisodes = [];

    for (let i = 0; i < jsonContent.length; i++) {
        const episode = jsonContent[i];

        if (!global.isPlayableEpisodeDuration(episode.duration)) {
            continue;
        }

        playableEpisodes.push(episode);
    }

    playableEpisodes.sort((left, right) => {
        const publishedDiff = getPublishedTimestamp(right.published) - getPublishedTimestamp(left.published);

        if (publishedDiff !== 0) {
            return publishedDiff;
        }

        return (right.episodeTitle || '').localeCompare(left.episodeTitle || '');
    });

    const episodesPerPodcast = new Map();
    const normalizedContent = [];

    for (let i = 0; i < playableEpisodes.length; i++) {
        const episode = playableEpisodes[i];
        const podcastName = episode.channelName || '';
        const podcastCount = episodesPerPodcast.get(podcastName) || 0;

        if (podcastCount >= 50) {
            continue;
        }

        episodesPerPodcast.set(podcastName, podcastCount + 1);
        normalizedContent.push(episode);

        if (normalizedContent.length >= 100) {
            break;
        }
    }

    return normalizedContent;
}

function normalizeStoredEpisodeDuration(duration) {
    const normalizedDuration = global.normalizeEpisodeDuration(duration);

    return normalizedDuration === '-' ? '' : normalizedDuration;
}

function formatDurationFromSeconds(seconds) {
    const totalSeconds = Math.max(0, Math.floor(Number(seconds) || 0));

    if (totalSeconds <= 0) {
        return '-';
    }

    const time = global.getFullTime(totalSeconds);

    return (time.hours !== 0 ? time.hours + 'h ' : '') + time.minutes + 'min';
}

function resolveAudioDuration(url) {
    return new Promise((resolve) => {
        if (!url) {
            resolve(null);
            return;
        }

        const audio = document.createElement('audio');
        let settled = false;
        const timeoutId = setTimeout(() => {
            if (settled) {
                return;
            }

            settled = true;
            audio.src = '';
            resolve(null);
        }, 8000);

        const finish = (value) => {
            if (settled) {
                return;
            }

            settled = true;
            clearTimeout(timeoutId);
            audio.removeAttribute('src');
            audio.load();
            resolve(value);
        };

        audio.preload = 'metadata';
        audio.addEventListener('loadedmetadata', () => finish(audio.duration), { once: true });
        audio.addEventListener('error', () => finish(null), { once: true });
        audio.src = url;
        audio.load();
    });
}

async function resolveEpisodeDuration(item) {
    const normalizedDuration = global.normalizeEpisodeDuration(item.duration_formatted || item.duration);

    if (normalizedDuration !== '') {
        return normalizedDuration;
    }

    const resolvedSeconds = await resolveAudioDuration(item.url || item.link);

    if (!Number.isFinite(resolvedSeconds) || resolvedSeconds <= 0) {
        return '-';
    }

    return formatDurationFromSeconds(resolvedSeconds);
}

/**
 * Writes all queued episodes to disk in one pass.
 * @private
 * @param {Array} pendingEpisodes
 */
function flushSavedEpisodes(pendingEpisodes, durationUpdates) {
    if (pendingEpisodes.length === 0 && durationUpdates.size === 0) {
        return [];
    }

    let jsonContent = [];
    const insertedEpisodes = [];

    const savedEpisodes = fs.existsSync(global.newEpisodesSaveFilePath) ? fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8') : '';
    if (savedEpisodes !== '') {
        jsonContent = JSON.parse(savedEpisodes);
    }

    const existingTitles = new Set(jsonContent.map((episode) => episode.episodeUrl));
    const savedHistory = fs.existsSync(global.archivedFilePath) ? fs.readFileSync(global.archivedFilePath, 'utf-8') : '';
    const archivedUrls = new Set((savedHistory === '' ? [] : JSON.parse(savedHistory))
        .filter((episode) => episode.episodeUrl !== null && episode.episodeUrl !== undefined)
        .map((episode) => global.normalizeEpisodeUrl(episode.episodeUrl)));

    for (let i = 0; i < pendingEpisodes.length; i++) {
        const episode = pendingEpisodes[i];

        if (
            !existingTitles.has(episode.episodeUrl) &&
            !archivedUrls.has(global.normalizeEpisodeUrl(episode.episodeUrl))
        ) {
            jsonContent.push(episode);
            existingTitles.add(episode.episodeUrl);
            insertedEpisodes.push(episode);
        }
    }

    const playableEpisodes = [];

    for (let i = 0; i < jsonContent.length; i++) {
        const episode = jsonContent[i];
        let normalizedDuration = normalizeStoredEpisodeDuration(episode.duration);

        if (normalizedDuration === '' && episode.episodeUrl && durationUpdates.has(episode.episodeUrl)) {
            normalizedDuration = normalizeStoredEpisodeDuration(durationUpdates.get(episode.episodeUrl));
        }

        if (!global.isPlayableEpisodeDuration(normalizedDuration)) {
            continue;
        }

        episode.duration = normalizedDuration;
        playableEpisodes.push(episode);
    }

    fs.writeFileSync(global.newEpisodesSaveFilePath, JSON.stringify(normalizeNewEpisodes(playableEpisodes), null, 2));
    global.pruneHistoryFile();

    return insertedEpisodes;
}

/**
 * Writes recent episode timestamps in one pass.
 * @private
 * @param {Map<string, string>} recentEpisodeUpdates
 */
function flushRecentEpisodeUpdates(recentEpisodeUpdates) {
    if (recentEpisodeUpdates.size === 0) {
        return;
    }

    let jsonContent = {};

    if (fs.existsSync(global.recentEpisodePath) && fs.readFileSync(global.recentEpisodePath, 'utf-8') !== '') {
        jsonContent = JSON.parse(fs.readFileSync(global.recentEpisodePath, 'utf-8'));
    }

    recentEpisodeUpdates.forEach((episodeDate, feedUrl) => {
        jsonContent[feedUrl] = episodeDate;
    });

    fs.writeFileSync(global.recentEpisodePath, JSON.stringify(jsonContent, null, 2));
}

