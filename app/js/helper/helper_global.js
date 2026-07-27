'use strict';

const fs = require('fs');
const os = require('os');
const darkMode = require('../domain/dark_mode');
const sidebar = require('../domain/sidebar');

// ---------------------------------------------------------------------------------------------------------------------
// GLOBAL
// ---------------------------------------------------------------------------------------------------------------------

const saveDirPath = os.homedir() + (process.platform === 'linux' ? '/.podzycast' : '/podzycast-data');
const saveFilePath = saveDirPath + '/podzycast-favorite_podcasts.json';
const newEpisodesSaveFilePath = saveDirPath + '/podzycast-new_episodes.json';
const archivedFilePath = saveDirPath + '/podzycast-archived_episodes.json';
const statisticsFilePath = saveDirPath + '/podzycast-statistics.json';
const playlistFilePath = saveDirPath + '/podzycast-playlists.json';
const settingsFilePath = saveDirPath + '/podzycast-podcast_settings.json';
const preferencesFilePath = saveDirPath + '/podzycast-app_preferences.json';
const recentEpisodePath = saveDirPath + '/podzycast-recent_episodes.json';

module.exports.saveDirPath = saveDirPath;
module.exports.saveFilePath = saveFilePath;
module.exports.newEpisodesSaveFilePath = newEpisodesSaveFilePath;
module.exports.archivedFilePath = archivedFilePath;
module.exports.statisticsFilePath = statisticsFilePath;
module.exports.playlistFilePath = playlistFilePath;
module.exports.settingsFilePath = settingsFilePath;
module.exports.preferencesFilePath = preferencesFilePath;
module.exports.recentEpisodePath = recentEpisodePath;

module.exports.isWindows = process.platform === 'win32';
module.exports.isDarwin = process.platform === 'darwin';
module.exports.isLinux = process.platform === 'linux';

function init() {
    if (!fs.existsSync(saveDirPath)) {
        fs.mkdirSync(saveDirPath);
    }

    if (!fs.existsSync(saveFilePath)) {
        fs.openSync(saveFilePath, 'w');
    }

    if (!fs.existsSync(recentEpisodePath)) {
        fs.openSync(recentEpisodePath, 'w');
    }

    if (!fs.existsSync(newEpisodesSaveFilePath)) {
        fs.openSync(newEpisodesSaveFilePath, 'w');
    }

    if (!fs.existsSync(archivedFilePath)) {
        fs.openSync(archivedFilePath, 'w');
    }

    if (!fs.existsSync(statisticsFilePath)) {
        fs.openSync(statisticsFilePath, 'w');
    }

    if (!fs.existsSync(playlistFilePath)) {
        fs.openSync(playlistFilePath, 'w');
    }

    pruneNewEpisodesFile();

    pruneHistoryFile();
    refreshStatisticsFile();

    // check if user has old settings file
    if (fs.existsSync(settingsFilePath)) {
        upgradeSettingsFile();
    }

    if (!fs.existsSync(preferencesFilePath)) {
        fs.openSync(preferencesFilePath, 'w');

        setPreference('darkmode', true);
        setPreference('proxymode', false);
        setPreference('playspeed', 1.0);
        setPreference('volume', 0.75);
        setPreference('tray_enabled', false);
        setPreference('menu_bar_visible', false);
    } else if (fileExistsAndIsNotEmpty(preferencesFilePath)) {
        const preferencesContent = JSON.parse(fs.readFileSync(preferencesFilePath, 'utf-8'));

        if (Object.prototype.hasOwnProperty.call(preferencesContent, 'minimize')) {
            delete preferencesContent.minimize;
            fs.writeFileSync(preferencesFilePath, JSON.stringify(preferencesContent, null, 4));
        }
    }

    if (getPreference('tray_enabled') === undefined) {
        setPreference('tray_enabled', false);
    }

    if (getPreference('menu_bar_visible') === undefined) {
        setPreference('menu_bar_visible', false);
    }

    darkMode.initDarkMode();
    sidebar.init();

    document.getElementById('volume').value = getPreference('volume');
    document.getElementById('volume').dispatchEvent(new Event('input'));
    document.querySelector('#content-right-player-speed-indicator').innerHTML = getPreference('playspeed').toFixed(1) + 'x';
    document.getElementById('player').playbackRate = parseFloat(getPreference('playspeed'));
    document.getElementById('player').defaultPlaybackRate = parseFloat(getPreference('playspeed'));
}
module.exports.init = init;

function fileExistsAndIsNotEmpty(filePath) {
    return fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf-8') !== '';
}
module.exports.fileExistsAndIsNotEmpty = fileExistsAndIsNotEmpty;

function sanitizeString(input) {
    // https://owasp.org/www-community/xss-filter-evasion-cheatsheet
    // TODO: Whitelist malicious code
    // TODO: remove and cleanup code (using regex)
    // TODO: return clean string

    // const patterns = [
    //     /img/im,
    //     /src=/im,
    //     /sript/im
    // ]

    // for (let index = 0; index < patterns.length; index++) {
    //     const pattern = patterns[index];

    //     console.log(input.match(pattern))
    // }

    let temp = document.createElement('div');
    temp.innerHTML = input;
    let sanitized = temp.textContent || temp.innerText;

    return sanitized;
}
module.exports.sanitizeString = sanitizeString;

function upgradeSettingsFile() {
    let oldFilePath = settingsFilePath;
    let newFilePath = saveFilePath;

    // sync addToInbox values from old settings file
    if (fileExistsAndIsNotEmpty(oldFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(oldFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            setIsAddedToInbox(JsonContent[i].feedUrl, JsonContent[i].addToInbox);
        }
    }

    // create addToInbox value to any remaining items in the favorites file
    if (fileExistsAndIsNotEmpty(newFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(newFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            // eslint-disable-next-line no-prototype-builtins
            if (!JsonContent[i].hasOwnProperty('addToInbox')) {
                setIsAddedToInbox(JsonContent[i].feedUrl, true);
            }
        }
    }

    // rename old settings file so that it is not processed again in the future
    fs.renameSync(oldFilePath, oldFilePath + '.old');
}

function isAlreadySaved(_FeedUrl) {
    let FeedExists = false;

    if (fs.readFileSync(saveFilePath, 'utf-8') !== '') {
        let JsonContent = JSON.parse(fs.readFileSync(saveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i ++) {
            if (JsonContent[i].feedUrl === _FeedUrl) {
                FeedExists = true;
                break;
            }
        }
    }

    return FeedExists;
}
module.exports.isAlreadySaved = isAlreadySaved;

function isEpisodeAlreadySaved(_EpisodeTitle) {
    let FeedExists = false;

    if (fs.readFileSync(newEpisodesSaveFilePath, 'utf-8') !== '') {
        let JsonContent = JSON.parse(fs.readFileSync(newEpisodesSaveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i ++) {
            if (JsonContent[i].episodeTitle === _EpisodeTitle) {
                FeedExists = true;
                break;
            }
        }
    }

    return FeedExists;
}
module.exports.isEpisodeAlreadySaved = isEpisodeAlreadySaved;

function isEpisodeInNewEpisodes(_EpisodeUrl) {
    let EpisodeExists = false;
    const normalizedEpisodeUrl = normalizeEpisodeUrl(_EpisodeUrl);

    if (fs.readFileSync(newEpisodesSaveFilePath, 'utf-8') !== '') {
        let JsonContent = JSON.parse(fs.readFileSync(newEpisodesSaveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i ++) {
            if (normalizeEpisodeUrl(JsonContent[i].episodeUrl) === normalizedEpisodeUrl) {
                EpisodeExists = true;
                break;
            }
        }
    }

    return EpisodeExists;
}
module.exports.isEpisodeInNewEpisodes = isEpisodeInNewEpisodes;

function normalizeEpisodeUrl(value) {
    if (typeof value !== 'string') {
        return '';
    }

    return value.replace(/&amp;/g, '&').trim();
}

module.exports.normalizeEpisodeUrl = normalizeEpisodeUrl;

function getEpisodeIdentity(episode) {
    if (episode === null || episode === undefined || typeof episode !== 'object') {
        return '';
    }

    const normalizedUrl = normalizeEpisodeUrl(episode.episodeUrl);

    if (normalizedUrl !== '') {
        return normalizedUrl;
    }

    return [episode.channelName || '', episode.episodeTitle || ''].join('::').trim();
}

function filterArchivedEpisodes(episodes) {
    const archivedEpisodes = readJsonArray(archivedFilePath);

    if (archivedEpisodes.length === 0) {
        return episodes.slice();
    }

    const archivedEpisodeIdentities = new Set();

    for (let i = 0; i < archivedEpisodes.length; i++) {
        const identity = getEpisodeIdentity(archivedEpisodes[i]);

        if (identity !== '') {
            archivedEpisodeIdentities.add(identity);
        }
    }

    if (archivedEpisodeIdentities.size === 0) {
        return episodes.slice();
    }

    return episodes.filter((episode) => !archivedEpisodeIdentities.has(getEpisodeIdentity(episode)));
}

function getFeedRecentEpisodeDate(feedUrl) {
    if (fileExistsAndIsNotEmpty(recentEpisodePath)) {
        const jsonContent = JSON.parse(fs.readFileSync(recentEpisodePath, 'utf-8'));
        return jsonContent[feedUrl];
    }

    return null;
}
module.exports.getFeedRecentEpisodeDate = getFeedRecentEpisodeDate;

function addRecentEpisode(feedUrl, episodeDate) {
    let jsonContent = {};
    if (fileExistsAndIsNotEmpty(recentEpisodePath)) {
        jsonContent = JSON.parse(fs.readFileSync(recentEpisodePath, 'utf-8'));
    }

    jsonContent[feedUrl] = episodeDate;

    fs.writeFileSync(recentEpisodePath, JSON.stringify(jsonContent, null, 2));
}
module.exports.addRecentEpisode = addRecentEpisode;

function readJsonArray(filePath) {
    if (!fileExistsAndIsNotEmpty(filePath)) {
        return [];
    }

    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function readJsonObject(filePath) {
    if (!fileExistsAndIsNotEmpty(filePath)) {
        return null;
    }

    try {
        const content = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

        return (content !== null && typeof content === 'object' && !Array.isArray(content)) ? content : null;
    } catch (_Error) {
        return null;
    }
}

function normalizePositiveInteger(value) {
    const normalizedValue = Number(value);

    if (!Number.isFinite(normalizedValue) || normalizedValue <= 0) {
        return 0;
    }

    return Math.floor(normalizedValue);
}

function getStoredEpisodeListeningSeconds(snapshot) {
    if (snapshot === null || snapshot === undefined) {
        return 0;
    }

    if (typeof snapshot === 'number') {
        return normalizePositiveInteger(snapshot);
    }

    if (typeof snapshot === 'object') {
        return normalizePositiveInteger(snapshot.listeningSeconds || snapshot.listenedSeconds);
    }

    return 0;
}

function getListeningSeconds(episode) {
    const listenedSeconds = Number(episode.listenedSeconds);

    if (Number.isFinite(listenedSeconds) && listenedSeconds > 0) {
        return listenedSeconds;
    }

    const playbackPosition = Number(episode.playbackPosition);
    return Number.isFinite(playbackPosition) && playbackPosition > 0 ? playbackPosition : 0;
}

function getPodcastName(entry) {
    return entry.channelName || entry.collectionName || '';
}

function getStatisticsBase() {
    return {
        version: 1,
        subscribedPodcastsCount: 0,
        totalListeningSeconds: 0,
        podcastsWithListeningTime: 0,
        neverListenedPodcastsCount: 0,
        averageListeningSecondsPerPodcast: 0,
        completedEpisodesCount: 0,
        playlistsCount: 0,
        podcastListeningSeconds: {},
        episodeListeningSnapshots: {},
        completedEpisodeIdentities: {},
        mostListenedPodcast: {
            channelName: 'None',
            listeningSeconds: 0
        },
        leastListenedPodcast: {
            channelName: 'None',
            listeningSeconds: 0
        },
        updatedAt: null
    };
}

function refreshStatisticsFile() {
    const previousStatistics = readJsonObject(statisticsFilePath) || getStatisticsBase();
    const statisticsContent = getStatisticsBase();
    const subscriptions = readJsonArray(saveFilePath);
    const subscribedPodcastNames = new Set(subscriptions.map((podcast) => getPodcastName(podcast)));
    const podcastListeningSeconds = new Map();
    const episodeListeningSnapshots = Object.assign({}, previousStatistics.episodeListeningSnapshots || {});
    const completedEpisodeIdentities = new Set(Object.keys(previousStatistics.completedEpisodeIdentities || {}));
    const previousPodcastListeningSeconds = previousStatistics.podcastListeningSeconds || {};

    statisticsContent.subscribedPodcastsCount = subscriptions.length;
    statisticsContent.playlistsCount = readJsonArray(playlistFilePath).length;

    for (let i = 0; i < subscriptions.length; i++) {
        const podcastName = getPodcastName(subscriptions[i]);
        podcastListeningSeconds.set(podcastName, normalizePositiveInteger(previousPodcastListeningSeconds[podcastName]));
    }

    Object.keys(previousPodcastListeningSeconds).forEach((podcastName) => {
        if (!podcastListeningSeconds.has(podcastName)) {
            podcastListeningSeconds.set(podcastName, normalizePositiveInteger(previousPodcastListeningSeconds[podcastName]));
        }
    });

    const updateEpisodeListeningTotals = (episode) => {
        const podcastName = getPodcastName(episode);
        const episodeIdentity = getEpisodeIdentity(episode);

        if (!subscribedPodcastNames.has(podcastName) || episodeIdentity === '') {
            return;
        }

        const listenedSeconds = getListeningSeconds(episode);
        const storedListeningSeconds = getStoredEpisodeListeningSeconds(episodeListeningSnapshots[episodeIdentity]);

        if (listenedSeconds > storedListeningSeconds) {
            podcastListeningSeconds.set(podcastName, normalizePositiveInteger(podcastListeningSeconds.get(podcastName)) + (listenedSeconds - storedListeningSeconds));
        } else if (!podcastListeningSeconds.has(podcastName)) {
            podcastListeningSeconds.set(podcastName, 0);
        }

        episodeListeningSnapshots[episodeIdentity] = {
            channelName: podcastName,
            listeningSeconds: Math.max(storedListeningSeconds, listenedSeconds)
        };

        if (episode.archivedType !== undefined) {
            completedEpisodeIdentities.add(episodeIdentity);
        }
    };

    const archivedEpisodes = readJsonArray(archivedFilePath);
    for (let i = 0; i < archivedEpisodes.length; i++) {
        updateEpisodeListeningTotals(archivedEpisodes[i]);
    }

    const newEpisodes = readJsonArray(newEpisodesSaveFilePath);
    for (let i = 0; i < newEpisodes.length; i++) {
        updateEpisodeListeningTotals(newEpisodes[i]);
    }

    statisticsContent.completedEpisodeIdentities = Object.fromEntries(Array.from(completedEpisodeIdentities).map((identity) => [identity, true]));
    statisticsContent.completedEpisodesCount = completedEpisodeIdentities.size;
    statisticsContent.podcastListeningSeconds = {};

    podcastListeningSeconds.forEach((listeningSeconds, channelName) => {
        statisticsContent.podcastListeningSeconds[channelName] = normalizePositiveInteger(listeningSeconds);
    });

    let mostListenedPodcast = {
        channelName: 'None',
        listeningSeconds: 0
    };
    let leastListenedPodcast = {
        channelName: 'None',
        listeningSeconds: 0
    };

    subscriptions.forEach((subscription) => {
        const channelName = getPodcastName(subscription);
        const listeningSeconds = normalizePositiveInteger(statisticsContent.podcastListeningSeconds[channelName]);

        statisticsContent.totalListeningSeconds += listeningSeconds;

        if (listeningSeconds > 0) {
            statisticsContent.podcastsWithListeningTime++;
        }

        if (mostListenedPodcast.channelName === 'None' || listeningSeconds > mostListenedPodcast.listeningSeconds) {
            mostListenedPodcast = {
                channelName,
                listeningSeconds
            };
        }

        if (leastListenedPodcast.channelName === 'None' || listeningSeconds < leastListenedPodcast.listeningSeconds) {
            leastListenedPodcast = {
                channelName,
                listeningSeconds
            };
        }
    });

    statisticsContent.neverListenedPodcastsCount = statisticsContent.subscribedPodcastsCount - statisticsContent.podcastsWithListeningTime;
    statisticsContent.averageListeningSecondsPerPodcast = (statisticsContent.subscribedPodcastsCount > 0)
        ? Math.floor(statisticsContent.totalListeningSeconds / statisticsContent.subscribedPodcastsCount)
        : 0;
    statisticsContent.mostListenedPodcast = mostListenedPodcast;
    statisticsContent.leastListenedPodcast = (statisticsContent.subscribedPodcastsCount > 0)
        ? leastListenedPodcast
        : {
            channelName: 'None',
            listeningSeconds: 0
        };
    statisticsContent.updatedAt = new Date().toISOString();

    fs.writeFileSync(statisticsFilePath, JSON.stringify(statisticsContent, null, 2));
}
module.exports.refreshStatisticsFile = refreshStatisticsFile;

function getStatisticsContent() {
    refreshStatisticsFile();

    return JSON.parse(fs.readFileSync(statisticsFilePath, 'utf-8'));
}
module.exports.getStatisticsContent = getStatisticsContent;

function formatListeningDuration(seconds) {
    let remainingSeconds = Math.max(0, Math.floor(seconds));

    const minutes = Math.floor(remainingSeconds / 60);
    remainingSeconds -= minutes * 60;

    const hours = Math.floor(minutes / 60);
    const displayedMinutes = minutes % 60;

    const days = Math.floor(hours / 24);
    const displayedHours = hours % 24;

    const months = Math.floor(days / 30);
    const displayedDays = days % 30;

    const years = Math.floor(months / 12);
    const displayedMonths = months % 12;

    const parts = [];

    if (years > 0) {
        parts.push(years + 'y');
    }

    if (displayedMonths > 0) {
        parts.push(displayedMonths + 'mo');
    }

    if (displayedDays > 0) {
        parts.push(displayedDays + 'd');
    }

    if (displayedHours > 0) {
        parts.push(displayedHours + 'h');
    }

    parts.push(displayedMinutes + 'm');

    return parts.join(' ');
}
module.exports.formatListeningDuration = formatListeningDuration;

function getPublishedTimestamp(value) {
    if (value === undefined || value === null) {
        return 0;
    }

    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? 0 : timestamp;
}

function pruneHistoryFile() {
    if (!fileExistsAndIsNotEmpty(archivedFilePath)) {
        return;
    }

    const archivedFileContent = fs.readFileSync(archivedFilePath, 'utf-8');
    let archivedContent = JSON.parse(archivedFileContent);

    if (!fileExistsAndIsNotEmpty(newEpisodesSaveFilePath)) {
        if (archivedContent.length > 100) {
            archivedContent = archivedContent.slice(archivedContent.length - 100);
        }

        const formattedArchiveContent = JSON.stringify(archivedContent, null, 2);

        if (archivedFileContent !== formattedArchiveContent) {
            fs.writeFileSync(archivedFilePath, formattedArchiveContent);
        }

        return;
    }

    const visibleEpisodes = JSON.parse(fs.readFileSync(newEpisodesSaveFilePath, 'utf-8'));
    const cutoffByPodcast = new Map();

    for (let i = 0; i < visibleEpisodes.length; i++) {
        const episode = visibleEpisodes[i];
        const podcastName = episode.channelName || '';
        const episodeTimestamp = getPublishedTimestamp(episode.published);

        if (!cutoffByPodcast.has(podcastName) || episodeTimestamp < cutoffByPodcast.get(podcastName)) {
            cutoffByPodcast.set(podcastName, episodeTimestamp);
        }
    }

    const filteredContent = [];

    for (let i = 0; i < archivedContent.length; i++) {
        const archivedEpisode = archivedContent[i];
        const podcastName = archivedEpisode.channelName || '';
        const cutoffTimestamp = cutoffByPodcast.get(podcastName);
        const archivedTimestamp = getPublishedTimestamp(archivedEpisode.published);

        if (cutoffTimestamp === undefined || archivedTimestamp === 0) {
            filteredContent.push(archivedEpisode);
            continue;
        }

        if (archivedTimestamp >= cutoffTimestamp) {
            filteredContent.push(archivedEpisode);
        }
    }

    const normalizedContent = (filteredContent.length > 100)
        ? filteredContent.slice(filteredContent.length - 100)
        : filteredContent;

    const formattedArchiveContent = JSON.stringify(normalizedContent, null, 2);

    if (archivedFileContent !== formattedArchiveContent) {
        fs.writeFileSync(archivedFilePath, formattedArchiveContent);
    }
}
module.exports.pruneHistoryFile = pruneHistoryFile;

function pruneNewEpisodesFile() {
    if (!fileExistsAndIsNotEmpty(newEpisodesSaveFilePath)) {
        return;
    }

    const newEpisodesContent = JSON.parse(fs.readFileSync(newEpisodesSaveFilePath, 'utf-8'));
    const normalizedContent = filterArchivedEpisodes(newEpisodesContent)
        .filter((episode) => episode !== null && typeof episode === 'object')
        .sort((left, right) => {
            const publishedDiff = getPublishedTimestamp(right.published) - getPublishedTimestamp(left.published);

            if (publishedDiff !== 0) {
                return publishedDiff;
            }

            return (right.episodeTitle || '').localeCompare(left.episodeTitle || '');
        })
        .slice(0, 100);

    const formattedNewEpisodesContent = JSON.stringify(normalizedContent, null, 2);

    if (fs.readFileSync(newEpisodesSaveFilePath, 'utf-8') !== formattedNewEpisodesContent) {
        fs.writeFileSync(newEpisodesSaveFilePath, formattedNewEpisodesContent);
    }
}
module.exports.pruneNewEpisodesFile = pruneNewEpisodesFile;

function isAlreadyInPlaylist(_ListName, _PodcastName) {
    let JsonContent = JSON.parse(fs.readFileSync(playlistFilePath, 'utf-8'));
    let Result = false;


    for (let i = 0; i < JsonContent.length; i++) {
        if (JsonContent[i].playlistName === _ListName) {
            for (let j = 0; j < JsonContent[i].podcastList.length; j++) {
                if (JsonContent[i].podcastList[j] === _PodcastName) {
                    Result = true;
                    break;
                }
            }
        }
    }

    return Result;
}
module.exports.isAlreadyInPlaylist = isAlreadyInPlaylist;

function getValueFromFile(_File, _DestinationTag, _ReferenceTag, _Value) {
    let DestinationValue = null;
    const normalizedValue = (_ReferenceTag === 'episodeUrl') ? normalizeEpisodeUrl(_Value) : _Value;

    if (fileExistsAndIsNotEmpty(_File)) {
        let JsonContent = JSON.parse(fs.readFileSync(_File, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            const currentValue = (_ReferenceTag === 'episodeUrl') ? normalizeEpisodeUrl(JsonContent[i][_ReferenceTag]) : JsonContent[i][_ReferenceTag];

            if (currentValue === normalizedValue) {
                DestinationValue = JsonContent[i][_DestinationTag];
                break;
            }
        }
    }

    return DestinationValue;
}
module.exports.getValueFromFile = getValueFromFile;

function clearTextField(_InputField) {
    _InputField.value = '';
}
module.exports.clearTextField = clearTextField;

function focusTextField(_InputField) {
    document.getElementById(_InputField).focus();
}
module.exports.focusTextField = focusTextField;

function loseFocusTextField(_InputField) {
    document.getElementById(_InputField).blur();
}
module.exports.loseFocusTextField = loseFocusTextField;

function getFullTime(_TimeInSeconds) {
    let FullTime = {};
    let Hours = Math.floor(_TimeInSeconds / 3600);

    _TimeInSeconds = _TimeInSeconds - (Hours * 3600);

    let Minutes = Math.floor(_TimeInSeconds / 60);
    let Seconds = Math.floor(_TimeInSeconds - (Minutes * 60));

    FullTime.hours = Hours;
    FullTime.minutes = Minutes;
    FullTime.seconds = Seconds;

    return FullTime;
}
module.exports.getFullTime = getFullTime;

function parseFeedEpisodeDuration(_Duration) {
    let Time = {};
    let Hours = '0';
    let Minutes = '0';

    if (_Duration.length === 1) {
        Time = getFullTime(_Duration[0] * 60);
        Hours = '0';
        Minutes = Time.hours.toString();
    } else if (_Duration.length === 2) {
        Time = getFullTime(_Duration[0] * 60);
        Hours = Time.hours.toString();
        Minutes = Time.minutes.toString();
    } else {
        Hours = _Duration[0];
        Minutes = _Duration[1];
    }

    Hours = Hours.replace(/^0/, '');
    Minutes = Minutes.replace(/^0/, '');

    Time.hours = ((Hours === '') ? '0' : Hours);
    Time.minutes = Minutes;

    return Time;
}
module.exports.parseFeedEpisodeDuration = parseFeedEpisodeDuration;

function normalizeEpisodeDuration(_Duration) {
    if (_Duration === undefined || _Duration === null) {
        return '';
    }

    const Duration = String(_Duration).trim();

    if (Duration === '' || Duration.toLowerCase() === 'unknown') {
        return '';
    }

    return Duration;
}
module.exports.normalizeEpisodeDuration = normalizeEpisodeDuration;

function isPlayableEpisodeDuration(_Duration) {
    const normalizedDuration = normalizeEpisodeDuration(_Duration);

    return normalizedDuration !== '' && normalizedDuration !== '-';
}
module.exports.isPlayableEpisodeDuration = isPlayableEpisodeDuration;

// ---------------------------------------------------------------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------------------------------------------------------------

function isProxySet() {
    return getPreference('proxy_enabled', false);
}
module.exports.isProxySet = isProxySet;

/**
 * @deprecated No longer needed after merging of settings and favorites files.
 * @param {string} _PodcastName
 * @param {string} _FeedUrl
 */
// eslint-disable-next-line no-unused-vars
function addToSettings(_PodcastName, _FeedUrl) {
    if (fs.existsSync(settingsFilePath)) {
        let SettingsObject =
        {
            'podcastName': _PodcastName,
            'feedUrl': _FeedUrl,
            'addToInbox': true
        };

        let JsonContent = [];

        if (fileExistsAndIsNotEmpty(settingsFilePath)) {
            JsonContent = JSON.parse(fs.readFileSync(settingsFilePath, 'utf-8'));
        } else {
            fs.writeFileSync(settingsFilePath, JSON.stringify(JsonContent, null, 2));
        }

        if (!isInSettings(_FeedUrl)) {
            JsonContent.push(SettingsObject);
        }

        fs.writeFileSync(settingsFilePath, JSON.stringify(JsonContent, null, 2));
    }
}

/**
 * @deprecated Replaced with isAddedToInbox to improve usage clarity
 * @param {*} _FeedUrl
 */
// eslint-disable-next-line no-unused-vars
function getSettings(_FeedUrl) {
    let ToInbox = true;

    if (fileExistsAndIsNotEmpty(saveFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(saveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            if (JsonContent[i].feedUrl === _FeedUrl) {
                ToInbox = JsonContent[i].addToInbox;

                break;
            }
        }
    }

    return ToInbox;
}

function isAddedToInbox(_FeedUrl) {
    let ToInbox = true;

    if (fileExistsAndIsNotEmpty(saveFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(saveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            if (JsonContent[i].feedUrl === _FeedUrl) {
                ToInbox = JsonContent[i].addToInbox;
                break;
            }
        }
    }

    return ToInbox;
}
module.exports.isAddedToInbox = isAddedToInbox;

/** @private */
function isInSettings(_FeedUrl) {
    let Result = false;

    if (fileExistsAndIsNotEmpty(saveFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(saveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            if (JsonContent[i].feedUrl === _FeedUrl) {
                Result = true;
                break;
            }
        }
    }

    return Result;
}

/**
 * @deprecated Replaced with setIsAddedToInbox to improve usage clarity
 * @param {*} _FeedUrl
 * @param {*} _ToInbox
 */
// eslint-disable-next-line no-unused-vars
function changeSettings(_FeedUrl, _ToInbox) {
    if (fileExistsAndIsNotEmpty(saveFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(saveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            if (JsonContent[i].feedUrl === _FeedUrl) {
                JsonContent[i].addToInbox = _ToInbox;
                break;
            }
        }

        fs.writeFileSync(saveFilePath, JSON.stringify(JsonContent, null, 2));
    }
}

function setIsAddedToInbox(_FeedUrl, _ToInbox) {
    if (fileExistsAndIsNotEmpty(saveFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(saveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            if (JsonContent[i].feedUrl === _FeedUrl) {
                JsonContent[i].addToInbox = _ToInbox;
                break;
            }
        }

        fs.writeFileSync(saveFilePath, JSON.stringify(JsonContent, null, 2));
    }
}
module.exports.setIsAddedToInbox = setIsAddedToInbox;

// ---------------------------------------------------------------------------------------------------------------------
// PREFERENCES
// ---------------------------------------------------------------------------------------------------------------------

function setPreference(key, value) {
    if (fs.existsSync(preferencesFilePath)) {
        let JsonContent = {};

        if (fs.readFileSync(preferencesFilePath, 'utf-8') === '') {
            JsonContent = {};
        } else {
            JsonContent = JSON.parse(fs.readFileSync(preferencesFilePath, 'utf-8'));
        }

        JsonContent[key] = value;

        fs.writeFileSync(preferencesFilePath, JSON.stringify(JsonContent, null, 4));
    }
}
module.exports.setPreference = setPreference;

/**
 * @param {string} key - JSON key to search for in preferences file.
 * @param {any | undefined} defaultReturnValue - [optional] Value returned if key does not exist.
 * @returns {any | undefined} Value stored at key.
 * If defaultReturnValue is specified, that will be returned if the key is not found.
 * Otherwise returns undefined.
 */
function getPreference(key, defaultReturnValue) {
    if (fileExistsAndIsNotEmpty(preferencesFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(preferencesFilePath, 'utf-8'));

        if (JsonContent[key] === undefined && defaultReturnValue !== undefined) {
            return defaultReturnValue;
        } else {
            return JsonContent[key];
        }
    }
}
module.exports.getPreference = getPreference;
