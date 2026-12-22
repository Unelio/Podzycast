'use strict';

const fs = require('fs');
const { Vibrant } = require('node-vibrant/worker');
const anime = require('animejs');
const { ipcRenderer } = require('electron');
const global = require('../helper/helper_global');
const entries = require('../helper/helper_entries');
const navigation = require('../helper/helper_navigation');
const Slider = require('../classes/slider_class');
let CContentHelper = require('../helper/content');
let CPlayer = require('../helper/player');

let helper = new CContentHelper();
let player = new CPlayer();
let playerVolume = 0.75;
let volumeOff = false;
let slider = undefined;
let progressAnimationFrame = null;
let playbackStatisticsState = {
    source: null,
    lastSyncAt: 0
};
const MIN_PLAYER_SPEED = 0.2;
const MAX_PLAYER_SPEED = 4.0;
const PLAYER_SPEED_INCREMENT = 0.1;
const PLAYER_ARTWORK_FALLBACK_LIGHT = './img/podzycast-placeholder-dark.png';
const PLAYER_ARTWORK_FALLBACK_DARK = './img/podzycast-placeholder-light.png';
const DONE_PLAYBACK_THRESHOLD = 75;

function init() {
    slider = new Slider(this);
    const Player = document.getElementById('player');

    Player.addEventListener('play', startProgressAnimation);
    Player.addEventListener('pause', stopProgressAnimation);
    Player.addEventListener('ended', stopProgressAnimation);
    Player.addEventListener('seeked', renderProgress);
    Player.addEventListener('durationchange', renderProgress);
}
module.exports.init = init;

// clamp number between 0 and 1
const clamp = (num) => Math.max(Math.min(num, 1), 0);

// ---------------------------------------------------------------------------------------------------------------------

function playNow(_Self, _SkipFinalizeCurrentEpisode = false) {
    let Player = document.getElementById('player');
    let PlayerSource = Player.getElementsByTagName('source')[0];
    const SourceUrl = _Self.getAttribute('url');
    const ResumePosition = getPlaybackPosition(SourceUrl);

    if (_SkipFinalizeCurrentEpisode === false) {
        finalizeCurrentEpisodeIfNeeded(Player, PlayerSource, SourceUrl);
    }

    // NOTE: Set current episode to play

    selectItem(_Self);

    Player.pause();

    // NOTE: Set the audio source

    PlayerSource.setAttribute('src', SourceUrl);
    PlayerSource.setAttribute('type', _Self.getAttribute('type'));

    Player.load();
    resetPlaybackStatistics(_Self.getAttribute('url'));
    Player.addEventListener('timeupdate', updateProgress, false);

    const startPlayback = () => {
        if (ResumePosition > 0) {
            Player.currentTime = ResumePosition;
        }

        setPlayerArtwork(
            normalizeArtworkValue(_Self.getAttribute('episodeImagekUrl')),
            resolvePodcastArtwork(_Self)
        );
        document.getElementById('content-right-player-title').innerHTML = _Self.getAttribute('title');
        playPlayer();
    };

    if (Player.readyState >= 1) {
        startPlayback();
    } else {
        Player.addEventListener('loadedmetadata', startPlayback, { once: true });
    }

    // TODO: needs new solution cause of IPC
    // const mainAppWindow = BrowserWindow.getAllWindows()[0];
    // mainAppWindow.setTitle(_Self.getAttribute('title'));
}
module.exports.playNow = playNow;

function finalizeCurrentEpisodeIfNeeded(Player, PlayerSource, NextSource) {
    if (PlayerSource === undefined) {
        return;
    }

    const CurrentSource = PlayerSource.getAttribute('src');

    if (CurrentSource === null || CurrentSource === '' || CurrentSource === NextSource) {
        return;
    }

    const CurrentTime = Number(Player.currentTime) || 0;
    const Progress = getPlayerProgress(Player);

    savePlaybackPosition(CurrentSource, CurrentTime, Progress, true);

    if (Progress >= DONE_PLAYBACK_THRESHOLD) {
        markEpisodeAsDone(CurrentSource);
    }
}

function markEpisodeAsDone(Source) {
    archiveCurrentEpisode(Source);
    updateDoneStateInVisibleLists(Source);
}

function finalizeEpisode(Source) {
    markEpisodeAsDone(Source);
    entries.deleteFromFile(Source);
    removeCurrentEpisodeFromNewEpisodesView(Source);
    navigation.setItemCounts();
}

function removeCurrentEpisodeFromNewEpisodesView(Source) {
    const menuEpisode = document.getElementById('menu-episodes');

    if (menuEpisode === null || !menuEpisode.classList.contains('selected')) {
        return;
    }

    const EpisodeElement = getEpisodeElementBySource(Source);

    if (EpisodeElement !== null) {
        entries.deleteFromListView(EpisodeElement);
    }
}

function archiveCurrentEpisode(Source) {
    const EpisodeElement = getEpisodeElementBySource(Source);

    if (EpisodeElement === null) {
        return;
    }

    const Player = document.getElementById('player');
    const PlaybackPosition = getStoredListeningSecondsForSource(Source);
    const Progress = getPlayerProgress(Player);

    entries.archiveEpisodeFromElement(EpisodeElement, PlaybackPosition, Progress);
}

function getStoredListeningSecondsForSource(Source) {
    if (!global.fileExistsAndIsNotEmpty(global.newEpisodesSaveFilePath)) {
        return 0;
    }

    const JsonContent = JSON.parse(fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8'));
    const normalizedSource = global.normalizeEpisodeUrl(Source);

    for (let i = 0; i < JsonContent.length; i++) {
        if (global.normalizeEpisodeUrl(JsonContent[i].episodeUrl) !== normalizedSource) {
            continue;
        }

        const listenedSeconds = Number(JsonContent[i].listenedSeconds);

        if (Number.isFinite(listenedSeconds) && listenedSeconds > 0) {
            return listenedSeconds;
        }

        const playbackPosition = Number(JsonContent[i].playbackPosition);

        if (Number.isFinite(playbackPosition) && playbackPosition > 0) {
            return playbackPosition;
        }

        break;
    }

    return 0;
}

function getEpisodeElementBySource(Source) {
    const EpisodeElements = document.querySelectorAll('[url]');

    for (let i = 0; i < EpisodeElements.length; i++) {
        if (EpisodeElements[i].getAttribute('url') === Source) {
            return EpisodeElements[i];
        }
    }

    return null;
}

function updateDoneStateInVisibleLists(Source) {
    let ListItems = document.getElementsByClassName('list-item-row-layout');

    for (let i = 0; i < ListItems.length; i++) {
        if (ListItems[i].getAttribute('url') !== Source || ListItems[i].children.length < 4) {
            continue;
        }

        createDoneFlag().then((doneFlag) => {
            ListItems[i].replaceChild(doneFlag, ListItems[i].children[3]);
        });
    }
}

async function createDoneFlag() {
    let DoneFlag = document.createElement('div');

    DoneFlag.innerHTML = await ipcRenderer.invoke('i18n', 'Done');
    DoneFlag.style.color = 'white';
    DoneFlag.style.backgroundColor = '#4CAF50';
    DoneFlag.classList.add('list-item-flag');

    return DoneFlag;
}

function getPlayerProgress(Player) {
    if (!Player || !Number.isFinite(Player.duration) || Player.duration <= 0) {
        return 0;
    }

    return Math.floor((100 * Player.currentTime) / Player.duration);
}

function setPlayerArtwork(img, fallbackArtwork) {
    const playerImg = document.getElementById('content-right-player-img');
    const episodeArtwork = normalizeArtworkValue(img);
    const podcastArtwork = normalizeArtworkValue(fallbackArtwork);
    const artwork = episodeArtwork || podcastArtwork || getPlayerArtworkFallback();
    const fallbackStage = episodeArtwork && podcastArtwork && episodeArtwork !== podcastArtwork ? 'episode' : 'podcast';

    playerImg.onload = function () {
        playerImg.style.filter = 'none';
        activateArtworkAnimation(playerImg.src);
    };

    playerImg.onerror = function () {
        if (playerImg.dataset.fallbackArtwork === 'episode' && podcastArtwork) {
            playerImg.dataset.fallbackArtwork = 'podcast';
            playerImg.src = podcastArtwork;
            return;
        }

        playerImg.onerror = null;
        playerImg.dataset.fallbackArtwork = 'placeholder';
        playerImg.src = getPlayerArtworkFallback();
    };

    playerImg.dataset.fallbackArtwork = fallbackStage;
    playerImg.dataset.podcastArtwork = podcastArtwork || '';
    playerImg.src = artwork;
}

function resolvePodcastArtwork(element) {
    const podcastArtwork = normalizeArtworkValue(element.getAttribute('artworkUrl'));

    if (podcastArtwork) {
        return podcastArtwork;
    }

    const channelName = normalizeArtworkValue(element.getAttribute('channel'));

    if (!channelName) {
        return null;
    }

    const artwork100 = normalizeArtworkValue(global.getValueFromFile(global.saveFilePath, 'artworkUrl100', 'collectionName', channelName));
    if (artwork100) {
        return artwork100;
    }

    const artwork60 = normalizeArtworkValue(global.getValueFromFile(global.saveFilePath, 'artworkUrl60', 'collectionName', channelName));
    if (artwork60) {
        return artwork60;
    }

    return null;
}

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

function getPlayerArtworkFallback() {
    return isDarkThemeEnabled() ? PLAYER_ARTWORK_FALLBACK_DARK : PLAYER_ARTWORK_FALLBACK_LIGHT;
}

function isDarkThemeEnabled() {
    if (global.getPreference('darkmode', false) === true) {
        return true;
    }

    if (global.getPreference('lightmode', false) === true) {
        return false;
    }

    return window.matchMedia('(prefers-color-scheme: dark)').matches;
}


/**
 * Pick the most prominent color from the artwork
 * and setup an animation.
 *
 * @param {String} img Artwork URL
 */
function activateArtworkAnimation(img) {
    Vibrant.from(img).getPalette((err, palette) => {
        document.getElementById('content-right-player-img').style.boxShadow = `
            ${palette.Vibrant.hex} 0 -2px 10px,
            ${palette.Muted.hex} 0 -18px 40px
        `;

        anime({
            targets: ['#content-right-player-img'],
            opacity: [.5, 1],
            duration: 1200,
            loop: true,
            direction: 'alternate',
            easing: 'easeInOutSine'
        });

    });
}

/*
    Select a new list item. The current selection is cleared in any case.
    After that set the 'select-episode' class to the list item.

    Args:
        _Self (li): List item to select
*/
function selectItem(_Self) {
    helper.clearListSelection();

    _Self.classList.add('select-episode');
}


/*
    Access the player and skip foward by 30 sec.
*/
function playForward() {
    document.getElementById('player').currentTime += 30;
}
module.exports.playForward = playForward;

/*
    Access the player and skip backward by 30 sec.
*/
function playReply() {
    document.getElementById('player').currentTime -= 30;
}
module.exports.playReply = playReply;

/**
 * Increase the playback speed by PLAYER_SPEED_INCREMENT
 */
function speedUp() {
    let Player = document.getElementById('player');
    const rate = document.querySelector('#content-right-player-speed-indicator');

    Player.playbackRate = Player.playbackRate >= MAX_PLAYER_SPEED ? MIN_PLAYER_SPEED : Player.playbackRate + PLAYER_SPEED_INCREMENT;
    Player.defaultPlaybackRate = Player.playbackRate;
    rate.innerHTML = Player.playbackRate.toFixed(1) + 'x';

    saveSpeed(Player.playbackRate);
}
module.exports.speedUp = speedUp;

/**
 * Decrease the playback speed by PLAYER_SPEED_INCREMENT
 */
function speedDown() {
    let Player = document.getElementById('player');
    const rate = document.querySelector('#content-right-player-speed-indicator');

    Player.playbackRate = Player.playbackRate <= MIN_PLAYER_SPEED ? MAX_PLAYER_SPEED : Player.playbackRate - PLAYER_SPEED_INCREMENT;
    Player.defaultPlaybackRate = Player.playbackRate;
    rate.innerHTML = Player.playbackRate.toFixed(1) + 'x';

    saveSpeed(Player.playbackRate);
}
module.exports.speedDown = speedDown;

function renderProgress() {
    const Player = document.getElementById('player');
    const Value = Number.isFinite(Player.duration) && Player.duration > 0
        ? (100 * Player.currentTime) / Player.duration
        : 0;

    slider.setValue(Value);
}

function animateProgress() {
    progressAnimationFrame = null;
    const Player = document.getElementById('player');

    renderProgress();

    if (!Player.paused && !Player.ended) {
        progressAnimationFrame = window.requestAnimationFrame(animateProgress);
    }
}

function startProgressAnimation() {
    if (progressAnimationFrame === null) {
        animateProgress();
    }
}

function stopProgressAnimation() {
    if (progressAnimationFrame !== null) {
        window.cancelAnimationFrame(progressAnimationFrame);
        progressAnimationFrame = null;
    }

    renderProgress();
}

function updateProgress() {
    let Player = document.getElementById('player');
    let PlayerSource = Player.getElementsByTagName('source')[0];

    const Progress = getPlayerProgress(Player);
    savePlaybackPosition(PlayerSource.getAttribute('src'), Player.currentTime, Progress, Player.ended);

    renderProgress();

    if (Player.ended) {
        finalizeEpisode(PlayerSource.getAttribute('src'));
        nextEpisode(true);
        return;
    }

    // NOTE: Update player time in extended layout

    global.getFullTime(Player.duration);

    setPlaybackTime(Player.currentTime, 'content-right-player-time');
    setPlaybackTime(Player.duration, 'content-right-player-duration');

}

/**
 * Handle interaction with the main progressbar.
 * @param {number} _ProgressValue - value in percentage (0-100)
 */
function seekProgress(_ProgressValue) {
    let Player = document.getElementById('player');
    let PlayerSource = Player.getElementsByTagName('source')[0];
    Player.currentTime = (_ProgressValue / 100) * Player.duration;
    savePlaybackPosition(PlayerSource.getAttribute('src'), Player.currentTime, _ProgressValue, true);
}
module.exports.seekProgress = seekProgress;

/*
    Automatically start the next episode after the player progress ended.
    Start the next episode and then delete the current item from the list.
    If the current view is not the one where current episode is playing the playback is paused.
*/
function nextEpisode(_SkipFinalizeCurrentEpisode = false) {
    let AllListItems = document.getElementsByClassName('list-item-row-layout');
    let SelectedListItems = document.getElementsByClassName('select-episode');

    if (SelectedListItems.length === 1) {
        for (let i = 0; i < AllListItems.length; i++) {
            let Classes = AllListItems[i].getAttribute('class');

            if (Classes.includes('select-episode') && i < (AllListItems.length - 1)) {
                playNow(AllListItems[i + 1], _SkipFinalizeCurrentEpisode);

                // NOTE: No need to delete it if it's played from the podcast detail view
                ipcRenderer.invoke('i18n', 'Favorites').then((title) => {
                    if (document.getElementById('content-right-header').getElementsByTagName('h1')[0].innerHTML !== title) {
                        entries.deleteFromListView(AllListItems[i]);
                    }
                });
                break;

            } else if (i === (AllListItems.length - 1)) {
                // NOTE: Currently playling episode is the last item in the list
                // NOTE: No need to delete it if it's played from the podcast detail view
                ipcRenderer.invoke('i18n', 'Favorites').then((title) => {
                    if (document.getElementById('content-right-header').getElementsByTagName('h1')[0].innerHTML !== title) {
                        entries.deleteFromListView(AllListItems[i]);
                    }
                });
                pausePlayer();
            }
        }
    } else {
        // NOTE: Current list is not the one which contains the currently playing episode
        pausePlayer();
    }

    navigation.setItemCounts();
}

function setPlaybackTime(_Time, _ElementName) {
    let TimeElement = document.getElementById(_ElementName);
    let FullTime = global.getFullTime(Math.floor(_Time));

    if (!isNaN(FullTime.minutes)) {
        TimeElement.innerHTML = player.getPrettyTime(FullTime.hours) + ':' + player.getPrettyTime(FullTime.minutes) + ':' + player.getPrettyTime(FullTime.seconds);
    }
}
function savePlaybackPosition(_Source, _CurrentTime, _Progress, _Force = false) {
    const now = Date.now();
    const playbackState = getPlaybackStatisticsState(_Source, now);

    if (!_Force && now - playbackState.lastSyncAt < 2000) {
        return;
    }

    if (!global.fileExistsAndIsNotEmpty(global.newEpisodesSaveFilePath)) {
        return;
    }

    const JsonContent = JSON.parse(fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8'));
    let hasChanges = false;

    JsonContent.find((item) => {
        if (global.normalizeEpisodeUrl(item.episodeUrl) === global.normalizeEpisodeUrl(_Source)) {
            const elapsedSeconds = Math.max(0, (now - playbackState.lastSyncAt) / 1000);

            if (_Force || elapsedSeconds >= 2) {
                const listenedSeconds = Math.floor((Number(item.listenedSeconds) || 0) + elapsedSeconds);

                if (listenedSeconds > 0) {
                    item.listenedSeconds = listenedSeconds;
                } else {
                    delete item.listenedSeconds;
                }

                playbackState.lastSyncAt = now;
                hasChanges = true;
            }

            item.playbackPosition = _CurrentTime;
            item.progress = _Progress;
            hasChanges = true;
        }
    });

    if (hasChanges) {
        fs.writeFileSync(global.newEpisodesSaveFilePath, JSON.stringify(JsonContent, null, 2));
        global.refreshStatisticsFile();
    } else {
        playbackState.lastSyncAt = now;
    }
}

function resetPlaybackStatistics(source) {
    playbackStatisticsState.source = source;
    playbackStatisticsState.lastSyncAt = Date.now();
}

function getPlaybackStatisticsState(source, now) {
    if (playbackStatisticsState.source !== source) {
        playbackStatisticsState.source = source;
        playbackStatisticsState.lastSyncAt = now;
    }

    return playbackStatisticsState;
}

function togglePlayPauseButton() {
    let Button = document.getElementById('play-pause');
    (Button.getAttribute('mode') === 'play') ? playPlayer() : pausePlayer();
}

module.exports.togglePlayPauseButton = togglePlayPauseButton;

function playPlayer() {
    let Button = document.getElementById('play-pause');
    let Player = document.getElementById('player');

    Button.src = './img/pause-outline.svg';
    Button.setAttribute('mode', 'pause');
    document.getElementById('content-right-player-time').classList.add('active');

    Player.play();
}

function pausePlayer() {
    let Button = document.getElementById('play-pause');
    let Player = document.getElementById('player');
    let PlayerSource = Player.getElementsByTagName('source')[0];

    if (PlayerSource !== undefined) {
        savePlaybackPosition(PlayerSource.getAttribute('src'), Player.currentTime, Math.floor((100 * Player.currentTime) / Player.duration), true);
    }

    Button.src = './img/play-outline.svg';
    Button.setAttribute('mode', 'play');
    document.getElementById('content-right-player-time').classList.remove('active');

    Player.pause();
}

function getPlaybackPosition(_Source) {
    let PlaybackPosition = 0;

    if (global.fileExistsAndIsNotEmpty(global.newEpisodesSaveFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            if (global.normalizeEpisodeUrl(JsonContent[i].episodeUrl) === global.normalizeEpisodeUrl(_Source)) {
                PlaybackPosition = JsonContent[i].playbackPosition;
                break;
            }
        }
    }

    return PlaybackPosition;
}

function saveSpeed(_Value) {
    global.setPreference('playspeed', _Value);
}


// --------------------------------------------------------------------------------------------------------------------
// MARK: VOLUME HANDLING

/**
 * Increase the playback volume by an offset.
 * @param {float} _Offset - Offset value for increasing the volume, like 0.05 eq. 5%
 */
function increaseVolume(_Offset) {
    let volumeElement = document.getElementById('volume');
    let newVolumeValue = volumeElement.valueAsNumber + _Offset;

    volumeElement.value = newVolumeValue;
    updateVolume(newVolumeValue);
}
module.exports.increaseVolume = increaseVolume;

/**
 * Decrease the playback volume by an offset.
 * @param {float} _Offset - Offset value for increasing the volume, like 0.05 eq. 5%
 */
function decreaseVolume(_Offset) {
    let volumeElement = document.getElementById('volume');
    let newVolumeValue = volumeElement.valueAsNumber - _Offset;

    volumeElement.value = newVolumeValue;
    updateVolume(newVolumeValue);
}
module.exports.decreaseVolume = decreaseVolume;

/**
 * Set the volume by moving the volume slider dynamically.
 * @param {*} _Self - Volume slider
 */
function setVolume(_Self) {
    updateVolume(_Self.valueAsNumber);
}
module.exports.setVolume = setVolume;

function volumeToggle() {
    let Player = document.getElementById('player');
    let VolumeIcon = document.getElementById('volume-button');
    let VolumeFill = document.getElementById('volume-fill');

    if (volumeOff === true) {
        VolumeIcon.src = './img/volume-high-outline.svg';
        volumeOff = false;
        Player.volume = clamp(Math.exp(6.908 * playerVolume) / 1000);
        VolumeFill.style.width = parseFloat(playerVolume * 100).toFixed(2) + '%';
    } else {
        VolumeIcon.src = './img/volume-mute-outline.svg';
        volumeOff = true;
        Player.volume = 0;
        VolumeFill.style.width = '0%';
    }
}
module.exports.volumeToggle = volumeToggle;

function updateVolume(_VolumeValue) {
    let Player = document.getElementById('player');
    let VolumeIcon = document.getElementById('volume-button');
    let VolumeFill = document.getElementById('volume-fill');

    if (_VolumeValue <= 0.001) {
        VolumeIcon.src = './img/volume-off-outline.svg';
        Player.volume = 0.0;
        VolumeFill.style.width = '0%';
    } else {
        // creates a smooth exponential increase in volume rather than linear [0-1]
        Player.volume = clamp(Math.exp(6.908 * _VolumeValue) / 1000);
        VolumeFill.style.width = parseFloat(_VolumeValue * 100).toFixed(2) + '%';

        if (_VolumeValue <= 0.1) {
            VolumeIcon.src = './img/volume-off-outline.svg';
        } else if (_VolumeValue <= 0.4) {
            VolumeIcon.src = './img/volume-low-outline.svg';
        } else if (_VolumeValue <= 0.6) {
            VolumeIcon.src = './img/volume-medium-outline.svg';
        } else {
            VolumeIcon.src = './img/volume-high-outline.svg';
        }
    }

    if (volumeOff === false) {
        playerVolume = _VolumeValue;
    }

    global.setPreference('volume', _VolumeValue);
}
