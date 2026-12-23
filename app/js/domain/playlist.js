'use strict';

const fs = require('fs');
const { ipcRenderer } = require('electron');
const global = require('../helper/helper_global');
const navigation = require('../helper/helper_navigation');
const animation = require('./animation.js');
const dragHandler = require('./drag_handler');
const listItem = require('../interface/list_item');
const { infoIcon, deleteIcon, addEpisodeIcon } = require('../interface/icons');
const { loadAllPlaylists } = require('../classes/playlist');
const CContentHelper = require('../helper/content');

let helper = new CContentHelper();
let CPlayer = require('../helper/player');
let player = new CPlayer();

function normalizePlaylistName(_Name) {
    if (_Name.length <= 35) {
        return _Name;
    }

    return _Name.slice(0, 35).trimEnd() + '...';
}
module.exports.normalizePlaylistName = normalizePlaylistName;

function getInputEntry(_Name) {
    let InputItem = document.createElement('input');

    InputItem.value = _Name;
    InputItem.type = 'text';
    InputItem.disabled = true;

    return InputItem;
}

/**
 * Playlist creation and loading
 */

/**
 * Handle creation of a new playlist.
 * @param {str} _Value coming from the input
 * @param {str} _KeyCode coming from the keyboard event
 */
function createPlaylist(_Value, _KeyCode) {
    let newListInput = document.getElementById('new_list-input');

    if (_KeyCode === 'Enter' || _KeyCode === 'NumpadEnter') {
        let PlaylistName = normalizePlaylistName(_Value);
        let NewPlaylist = document.createElement('li');
        NewPlaylist.id = 'playlist-' + PlaylistName.toLowerCase().replaceAll(' ', '-');
        NewPlaylist.addEventListener('dragenter', dragHandler.handleDragEnter, false);
        NewPlaylist.addEventListener('dragover', dragHandler.handleDragOver, false);
        NewPlaylist.addEventListener('dragleave', dragHandler.handleDragLeave, false);
        NewPlaylist.addEventListener('drop', dragHandler.handleDrop, false);
        NewPlaylist.append(getInputEntry(PlaylistName));
        NewPlaylist.setAttribute('onclick', 'window.playlistAPI.clickItem(this);');

        let PlaylistList = document.getElementById('playlists').getElementsByTagName('ul')[0];
        PlaylistList.append(NewPlaylist);

        setContextMenu(NewPlaylist);

        let Playlist = {
            'playlistName': PlaylistName,
            'podcastList': [],
            'episodeList': []
        };

        let JsonContent = [];

        if (global.fileExistsAndIsNotEmpty(global.playlistFilePath)) {
            JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));
        } else {
            fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
        }

        JsonContent.push(Playlist);

        fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
        global.refreshStatisticsFile();

        global.clearTextField(newListInput);

    } else if (_KeyCode === 'Escape') {
        global.clearTextField(newListInput);
    }
}
module.exports.createPlaylist = createPlaylist;

/**
 * "Add"-button click handler to create a new playlist.
 */
function onPlaylistButtonClicked() {
    let inputField = document.getElementById('new_list-input');
    if (inputField.value === '') {
        inputField.focus();
    } else {
        // simulated Enter event
        createPlaylist(inputField.value, 'Enter');
    }
}
module.exports.onPlaylistButtonClicked = onPlaylistButtonClicked;

/**
 * Left panel playlist.
 * Item loading and DOM element builder.
 */
function loadPlaylists() {
    let allPlaylists = loadAllPlaylists(false);
    let ListOfPlaylists = document.getElementById('playlists').getElementsByTagName('ul')[0];

    allPlaylists.forEach((playlist) => {
        let PlaylistDomElement = document.createElement('li');
        PlaylistDomElement.id = playlist.id;
        PlaylistDomElement.addEventListener('dragenter', dragHandler.handleDragEnter, false);
        PlaylistDomElement.addEventListener('dragover', dragHandler.handleDragOver, false);
        PlaylistDomElement.addEventListener('dragleave', dragHandler.handleDragLeave, false);
        PlaylistDomElement.addEventListener('drop', dragHandler.handleDrop, false);
        PlaylistDomElement.append(getInputEntry(playlist.playlistName));
        PlaylistDomElement.setAttribute('onclick', 'window.playlistAPI.clickItem(this);');
        setContextMenu(PlaylistDomElement, playlist.playlistName);
        ListOfPlaylists.append(PlaylistDomElement);
    });
}
module.exports.loadPlaylists = loadPlaylists;

/** @private */
function setContextMenu(_Element) {
    _Element.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        ipcRenderer.send('show-ctx-menu-playlist', _Element.id);
    });
}

/**
 * Playlist renaming and content
 */

function enableRename(_Self) {
    let InputField = _Self.getElementsByTagName('input')[0];

    showPlaylistContent(_Self);

    InputField.dataset.renameOriginalValue = InputField.value;
    InputField.dataset.renameState = 'editing';
    InputField._renameOutsideMouseDown = (event) => {
        if (InputField.dataset.renameState !== 'editing') {
            return;
        }

        if (event.target === InputField) {
            return;
        }

        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        navigation.cancelRenameInline(InputField);
    };
    document.addEventListener('mousedown', InputField._renameOutsideMouseDown, true);
    InputField.onkeydown = (event) => {
        if (event.code === 'Enter' || event.code === 'NumpadEnter' || event.code === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
        }

        renamePlaylist(InputField, event.code);
    };
    InputField.onfocusout = () => {
        if (InputField.dataset.renameState === 'committed' || InputField.dataset.renameState === 'cancelled') {
            InputField.dataset.renameState = '';
            return;
        }

        navigation.cancelRenameInline(InputField);
    };
    InputField.disabled = false;
    InputField.focus();
    const nameLength = InputField.value.length;
    InputField.setSelectionRange(nameLength, nameLength);
}
module.exports.enableRename = enableRename;

function renamePlaylist(_Self, _KeyCode) {
    if (_KeyCode === 'Enter' || _KeyCode === 'NumpadEnter') {
        navigation.renamePlaylistInline(_Self);
        return;
    }

    if (_KeyCode === 'Escape') {
        navigation.cancelRenameInline(_Self);
    }
}
module.exports.renamePlaylist = renamePlaylist;

/**
 * TODO: Replace with new CPlaylist class
 * Load the actual playlist-detail view.
 * Show all episodes inside the playlist.
 * @param {this} _Self
 */
async function showPlaylistContent(_Self) {
    let PlaylistName = _Self.getElementsByTagName('input')[0].value;
    const deleteTitle = await ipcRenderer.invoke('i18n', 'Delete');

    helper.clearContent();
    navigation.setHeaderViewAction();
    navigation.clearMenuSelection();
    global.clearTextField(document.getElementById('search-input'));
    global.clearTextField(document.getElementById('new_list-input'));

    /**
     * TODO: header can be a input field as well for playlists
     * TODO: allow inline editing for playlist header
     */

    helper.setHeader(PlaylistName);

    _Self.classList.add('selected');

    let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));
    let episodeCount = 0;

    for (let i = 0; i < JsonContent.length; i++) {
        // if (_Self.innerHTML === JsonContent[i].playlistName)
        if (PlaylistName === JsonContent[i].playlistName) {
            const PlaylistEpisodeUrls = new Set();
            const NewEpisodesByUrl = new Map();

            if (global.fileExistsAndIsNotEmpty(global.newEpisodesSaveFilePath)) {
                let NewEpisodesJsonContent = JSON.parse(fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8'));
                const filteredEpisodes = NewEpisodesJsonContent.filter((episode) => global.isPlayableEpisodeDuration(episode.duration));

                if (filteredEpisodes.length !== NewEpisodesJsonContent.length) {
                    NewEpisodesJsonContent = filteredEpisodes;
                    fs.writeFileSync(global.newEpisodesSaveFilePath, JSON.stringify(NewEpisodesJsonContent, null, 2));
                    navigation.setItemCounts();
                }

                let List = document.getElementById('list');

                navigation.setGridLayout(List, false);

                for (let a = 0; a < NewEpisodesJsonContent.length; a++) {
                    const episode = NewEpisodesJsonContent[a];
                    NewEpisodesByUrl.set(episode.episodeUrl, episode);
                    const Artwork = listItem.resolvePodcastArtwork({ channel: episode.channelName, artwork: episode.artworkUrl });

                    if (JsonContent[i].podcastList.includes(episode.channelName)) {
                        let ListElement = listItem.buildListItem(new listItem.cListElement(
                            [
                                listItem.getImagePart(episode.episodeImage, Artwork),
                                listItem.getBoldTextPart(NewEpisodesJsonContent[a].episodeTitle),
                                listItem.getSubTextPart(global.normalizeEpisodeDuration(NewEpisodesJsonContent[a].duration) || global.normalizeEpisodeDuration(NewEpisodesJsonContent[a].episodeLength) || '-'),
                                listItem.getTextPart(NewEpisodesJsonContent[a].channelName),
                                listItem.getDescriptionPart(infoIcon, episode.episodeDescription || ''),
                                listItem.getIconButtonPart(deleteIcon),
                                listItem.getIconButtonPart(addEpisodeIcon)
                            ],
                            '5em 1fr 6em 1fr 5em 5em 5em'
                        ), listItem.eLayout.row);

                        if (player.isPlaying(NewEpisodesJsonContent[a].episodeUrl)) {
                            ListElement.classList.add('select-episode');
                        }

                        ListElement.setAttribute('channel', NewEpisodesJsonContent[a].channelName);
                        ListElement.setAttribute('title', NewEpisodesJsonContent[a].episodeTitle);
                        ListElement.setAttribute('type', NewEpisodesJsonContent[a].episodeType);
                        ListElement.setAttribute('url', NewEpisodesJsonContent[a].episodeUrl);
                        ListElement.setAttribute('length', NewEpisodesJsonContent[a].episodeLength);
                        ListElement.setAttribute('artworkUrl', Artwork);
                        ListElement.setAttribute('episodeImagekUrl', NewEpisodesJsonContent[a].episodeImage);
                        ListElement.setAttribute('published', episode.published || '');
                        ListElement.setAttribute('description', episode.episodeDescription || '');
                        ListElement.setAttribute('duration', episode.duration || '');
                        ListElement.setAttribute('playlist', PlaylistName);
                        ListElement.setAttribute('onclick', 'window.audioAPI.clickEpisode(this)');

                        PlaylistEpisodeUrls.add(episode.episodeUrl);
                        List.append(ListElement);
                        episodeCount++;
                    }
                }
            }

            if (Array.isArray(JsonContent[i].episodeList)) {
                let List = document.getElementById('list');

                navigation.setGridLayout(List, false);

                for (let a = 0; a < JsonContent[i].episodeList.length; a++) {
                    const PlaylistEpisode = JsonContent[i].episodeList[a];

                    if (PlaylistEpisode === null || PlaylistEpisode === undefined || PlaylistEpisode.episodeUrl === undefined) {
                        continue;
                    }

                    if (PlaylistEpisodeUrls.has(PlaylistEpisode.episodeUrl)) {
                        continue;
                    }

                    const NewEpisode = NewEpisodesByUrl.get(PlaylistEpisode.episodeUrl) || {};
                    const Artwork = listItem.resolvePodcastArtwork({
                        channel: PlaylistEpisode.channelName,
                        artwork: PlaylistEpisode.artworkUrl || NewEpisode.artworkUrl
                    });
                    const EpisodeArtwork = PlaylistEpisode.episodeImage || NewEpisode.episodeImage || '';
                    const ListElement = listItem.buildListItem(new listItem.cListElement(
                        [
                            listItem.getImagePart(EpisodeArtwork, Artwork),
                            listItem.getBoldTextPart(PlaylistEpisode.episodeTitle),
                            listItem.getSubTextPart(global.normalizeEpisodeDuration(PlaylistEpisode.duration) || global.normalizeEpisodeDuration(PlaylistEpisode.episodeLength) || '-'),
                            listItem.getTextPart(PlaylistEpisode.channelName),
                            listItem.getDescriptionPart(infoIcon, PlaylistEpisode.episodeDescription || ''),
                            listItem.getIconButtonPart('<i class="bi bi-trash3" onclick="event.stopPropagation(); window.playlistAPI.removeEpisode(this)" style="font-size: 1.3rem" title="' + global.sanitizeString(deleteTitle) + '"></i>')
                        ],
                        '5em 1fr 6em 1fr 5em 5em'
                    ), listItem.eLayout.row);

                    if (player.isPlaying(PlaylistEpisode.episodeUrl)) {
                        ListElement.classList.add('select-episode');
                    }

                    ListElement.setAttribute('channel', PlaylistEpisode.channelName);
                    ListElement.setAttribute('title', PlaylistEpisode.episodeTitle);
                    ListElement.setAttribute('type', PlaylistEpisode.episodeType);
                    ListElement.setAttribute('url', PlaylistEpisode.episodeUrl);
                    ListElement.setAttribute('length', PlaylistEpisode.episodeLength || PlaylistEpisode.duration || '');
                    ListElement.setAttribute('artworkUrl', Artwork);
                    ListElement.setAttribute('episodeImagekUrl', EpisodeArtwork);
                    ListElement.setAttribute('description', PlaylistEpisode.episodeDescription || '');
                    ListElement.setAttribute('published', PlaylistEpisode.published || '');
                    ListElement.setAttribute('duration', PlaylistEpisode.duration || '');
                    ListElement.setAttribute('playlist', PlaylistName);
                    ListElement.setAttribute('onclick', 'window.audioAPI.clickEpisode(this)');

                    List.append(ListElement);
                    episodeCount++;
                }
            }

            break;
        }
    }

}
module.exports.showPlaylistContent = showPlaylistContent;

function removeEpisode(_Self) {
    const EpisodeElement = _Self.parentElement.parentElement;
    const PlaylistName = EpisodeElement.getAttribute('playlist');
    const EpisodeUrl = EpisodeElement.getAttribute('url');

    animation.playListDeleteAnimation(EpisodeElement);

    setTimeout(function () {
        navigation.removeEpisodeFromPlaylist(PlaylistName, EpisodeUrl);
        showPlaylistContent(document.getElementById('playlist-' + PlaylistName.toLowerCase().replaceAll(' ', '-')));
    }, 500);
}
module.exports.removeEpisode = removeEpisode;
