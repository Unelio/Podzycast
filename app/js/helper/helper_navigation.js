'use strict';

const fs = require('fs');
const global = require('./helper_global');
const playlist = require('../domain/playlist');


// ---------------------------------------------------------------------------------------------------------------------
// LEFT COLUMN
// ---------------------------------------------------------------------------------------------------------------------

function setItemCounts() {
    let FavoritesCount = document.getElementById('menu-favorites').getElementsByClassName('menu-count')[0];

    if (global.fileExistsAndIsNotEmpty(global.saveFilePath)) {
        FavoritesCount.innerHTML = JSON.parse(fs.readFileSync(global.saveFilePath, 'utf-8')).length;
    } else {
        FavoritesCount.innerHTML = 0;
    }

    let NewEpisodesCount = document.getElementById('menu-episodes').getElementsByClassName('menu-count')[0];

    if (global.fileExistsAndIsNotEmpty(global.newEpisodesSaveFilePath)) {
        NewEpisodesCount.innerHTML = JSON.parse(fs.readFileSync(global.newEpisodesSaveFilePath, 'utf-8')).length;
    } else {
        NewEpisodesCount.innerHTML = 0;
    }
}
module.exports.setItemCounts = setItemCounts;

function clearPlaylists() {
    let AllInputFields = document.getElementById('playlists').getElementsByTagName('input');

    for (let i = 0; i < AllInputFields.length; i++) {
        if (!AllInputFields[i].disabled) {
            clearRenameFocus(AllInputFields[i]);
        }
    }
}
module.exports.clearPlaylists = clearPlaylists;

function clearRenameFocus(_Self) {
    if (_Self.dataset.renameState === 'cancelled') {
        _Self.dataset.renameState = '';
        return;
    }

    if (_Self.dataset.renameState === 'committed') {
        _Self.dataset.renameState = '';
        return;
    }

    if (_Self.value === '') {
        let HeaderName = document.getElementById('content-right-header').getElementsByTagName('h1')[0].innerHTML;

        _Self.value = HeaderName;
    }
    renamePlaylistInline(_Self);
}
module.exports.clearRenameFocus = clearRenameFocus;

function renamePlaylistInline(_Self) {
    if (_Self.value !== null && _Self.value !== '') {
        let HeaderName = document.getElementById('content-right-header').getElementsByTagName('h1')[0].innerHTML;
        let NewName = playlist.normalizePlaylistName(_Self.value);

        setPlaylistName(HeaderName, NewName);
        _Self.value = NewName;
        playlist.showPlaylistContent(_Self.parentElement);
        updatePlaylistId(HeaderName, NewName);

        removeRenameOutsideGuard(_Self);
        _Self.blur();
        _Self.disabled = true;
        _Self.dataset.renameState = 'committed';
    }
}
module.exports.renamePlaylistInline = renamePlaylistInline;

function cancelRenameInline(_Self) {
    if (_Self.dataset.renameOriginalValue !== undefined) {
        _Self.value = _Self.dataset.renameOriginalValue;
    }

    removeRenameOutsideGuard(_Self);
    _Self.blur();
    _Self.disabled = true;
    _Self.dataset.renameState = 'cancelled';
}
module.exports.cancelRenameInline = cancelRenameInline;

function removeRenameOutsideGuard(_Self) {
    if (_Self._renameOutsideMouseDown !== undefined) {
        document.removeEventListener('mousedown', _Self._renameOutsideMouseDown, true);
        delete _Self._renameOutsideMouseDown;
    }
}

/**
 *
 * @param {str} _OldName
 * @param {str} _NewName
 */
function setPlaylistName(_OldName, _NewName) {
    if (global.fileExistsAndIsNotEmpty(global.playlistFilePath)) {
        let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

        for (let i = 0; i < JsonContent.length; i++) {
            if (JsonContent[i].playlistName === _OldName) {
                JsonContent[i].playlistName = _NewName;
                break;
            }
        }

        fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
        global.refreshStatisticsFile();
    }
}
module.exports.setPlaylistName = setPlaylistName;

/**
 * @private
 * @param {str} _OldName
 * @param {str} _NewName
 */
function updatePlaylistId(_OldName, _NewName) {
    let OldId = 'playlist-' + _OldName.toLocaleLowerCase().replaceAll(' ', '-');
    let NewId = 'playlist-' + _NewName.toLocaleLowerCase().replaceAll(' ', '-');
    document.getElementById(OldId).id = NewId;
}

function setGridLayout(_List, _Enable) {
    resetLayout(_List);
    if (_Enable) {
        _List.classList.add('grid-layout');
    } else {
        _List.classList.remove('grid-layout');
    }
}
module.exports.setGridLayout = setGridLayout;

function setFlowLayout(_List, _Enable) {
    resetLayout(_List);
    (_Enable)
        ? _List.classList.add('d-flex', 'flex-wrap')
        : _List.classList.remove('d-flex', 'flex-wrap');
}
module.exports.setFlowLayout = setFlowLayout;

function resetLayout(_List) {
    _List.classList.remove('grid-layout');
    _List.classList.remove('d-flex', 'flex-wrap');
}


// ---------------------------------------------------------------------------------------------------------------------
// MARK: RIGHT COLUMN
// ---------------------------------------------------------------------------------------------------------------------

function setHeaderViewAction(_Mode) {
    switch (_Mode) {
        case 'list':
            document.getElementById('content-right-header-actions').innerHTML = '<i class="btn btn-light border bi bi-view-list" style="font-size: 1.3rem;"></i>';
            document.getElementById('content-right-header-actions').getElementsByTagName('i')[0].setAttribute('onclick', 'navigation.toggleList("list")');
            break;

        case 'grid':
            document.getElementById('content-right-header-actions').innerHTML = '<i class="btn btn-light border bi bi-grid-3x2-gap" style="font-size: 1.3rem;"></i>';
            document.getElementById('content-right-header-actions').getElementsByTagName('i')[0].setAttribute('onclick', 'navigation.toggleList("grid")');
            break;

        default: document.getElementById('content-right-header-actions').innerHTML = ''; break;
    }
}
module.exports.setHeaderViewAction = setHeaderViewAction;

function toggleList(_View) {
    let List = document.getElementById('list');
    switch (_View) {
        case 'list':
            setGridLayout(List, false);
            setHeaderViewAction('grid');
            break;

        case 'grid':
            setGridLayout(List, true);
            setHeaderViewAction('list');
            break;

        default: break;
    }
}
module.exports.toggleList = toggleList;

// ---------------------------------------------------------------------------------------------------------------------
// MARK: MENU & PLAYLISTS
// ---------------------------------------------------------------------------------------------------------------------

function clearMenuSelection() {
    let Menu = document.getElementById('menu');
    let ListItems = Menu.getElementsByTagName('li');
    let Playlists = document.getElementById('playlists').getElementsByTagName('li');

    for (let i = 0; i < ListItems.length; i++) {
        ListItems[i].classList.remove('selected');
    }

    for (let i = 0; i < Playlists.length; i++) {
        Playlists[i].classList.remove('selected');
    }
}
module.exports.clearMenuSelection = clearMenuSelection;

function dragToPlaylist(_PlaylistName, _PodcastName) {
    addToPlaylist(_PlaylistName, _PodcastName);
}
module.exports.dragToPlaylist = dragToPlaylist;

function addToPlaylist(_PlaylistName, _PodcastName) {
    let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

    for (let i = 0; i < JsonContent.length; i++) {
        if (JsonContent[i].playlistName === _PlaylistName) {
            let PodcastList = JsonContent[i].podcastList;

            if (!global.isAlreadyInPlaylist(_PlaylistName, _PodcastName)) {
                PodcastList.push(_PodcastName);
            }
            break;
        }
    }

    fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
    global.refreshStatisticsFile();
}
module.exports.addToPlaylist = addToPlaylist;

function addEpisodeToPlaylist(_PlaylistName, _Episode) {
    let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

    const normalizeValue = (value) => {
        if (value === undefined || value === null || value === 'undefined' || value === 'null') {
            return '';
        }

        return value;
    };

    const Episode = {
        channelName: normalizeValue(_Episode.channelName),
        episodeTitle: normalizeValue(_Episode.episodeTitle),
        episodeDescription: normalizeValue(_Episode.episodeDescription),
        episodeLength: normalizeValue(_Episode.episodeLength),
        episodeType: normalizeValue(_Episode.episodeType),
        episodeUrl: normalizeValue(_Episode.episodeUrl),
        episodeImage: normalizeValue(_Episode.episodeImage) || normalizeValue(_Episode.episodeImagekUrl),
        published: normalizeValue(_Episode.published),
        duration: normalizeValue(_Episode.duration),
        artworkUrl: normalizeValue(_Episode.artworkUrl) || normalizeValue(_Episode.episodeImage) || normalizeValue(_Episode.episodeImagekUrl)
    };

    if (Episode.episodeUrl === '' || Episode.episodeTitle === '') {
        return;
    }

    for (let i = 0; i < JsonContent.length; i++) {
        if (JsonContent[i].playlistName !== _PlaylistName) {
            continue;
        }

        if (!Array.isArray(JsonContent[i].episodeList)) {
            JsonContent[i].episodeList = [];
        }

        const alreadyAdded = JsonContent[i].episodeList.some((episode) => episode.episodeUrl === Episode.episodeUrl);

        if (!alreadyAdded) {
            JsonContent[i].episodeList.unshift(Episode);
        }

        break;
    }

    fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
    global.refreshStatisticsFile();
}
module.exports.addEpisodeToPlaylist = addEpisodeToPlaylist;

function removeEpisodeFromPlaylist(_PlaylistName, _EpisodeUrl) {
    let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

    for (let i = 0; i < JsonContent.length; i++) {
        if (JsonContent[i].playlistName !== _PlaylistName || !Array.isArray(JsonContent[i].episodeList)) {
            continue;
        }

        for (let j = JsonContent[i].episodeList.length - 1; j >= 0; j--) {
            if (JsonContent[i].episodeList[j].episodeUrl === _EpisodeUrl) {
                JsonContent[i].episodeList.splice(j, 1);
            }
        }

        break;
    }

    fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
    global.refreshStatisticsFile();
}
module.exports.removeEpisodeFromPlaylist = removeEpisodeFromPlaylist;

function removeFromPlaylist(_PlaylistName, _PodcastName) {
    let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));

    for (let i = 0; i < JsonContent.length; i++) {
        if (JsonContent[i].playlistName === _PlaylistName) {
            let PodcastList = JsonContent[i].podcastList;

            if (global.isAlreadyInPlaylist(_PlaylistName, _PodcastName)) {
                for (let j = PodcastList.length - 1; j >= 0; j--) {
                    if (PodcastList[j] === _PodcastName) {
                        PodcastList.splice(j, 1);
                    }
                }
            }

            break;
        }
    }

    fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
    global.refreshStatisticsFile();
}
module.exports.removeFromPlaylist = removeFromPlaylist;

function deletePlaylist(listItem) {
    let JsonContent = JSON.parse(fs.readFileSync(global.playlistFilePath, 'utf-8'));
    const playlistName = listItem.getElementsByTagName('input')[0].value;

    for (let i = 0; i < JsonContent.length; i++) {
        if (playlistName === JsonContent[i].playlistName) {
            JsonContent.splice(i, 1);
            break;
        }
    }

    fs.writeFileSync(global.playlistFilePath, JSON.stringify(JsonContent, null, 2));
    global.refreshStatisticsFile();

    listItem.remove();
}
module.exports.deletePlaylist = deletePlaylist;
