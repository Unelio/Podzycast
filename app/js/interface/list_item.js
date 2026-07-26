'use strict';

const global = require('../helper/helper_global');
const animation = require('../domain/animation.js');
const { translateSync } = require('../helper/i18n');

const podcastArtworkCache = new Map();

function getFavoriteTooltip(isSubscribed) {
    return translateSync(isSubscribed ? 'Unsubscribe' : 'Subscribe');
}

const eLayout = {
    row: 'list-item-row-layout',
    box: 'list-item-box-layout'
};
module.exports.eLayout = eLayout;

class cListElement {
    constructor(_Parts, _LayoutRatio) {
        this.Parts = _Parts;
        this.LayoutRatio = _LayoutRatio;
    }
}
module.exports.cListElement = cListElement;

function buildListItem(_JsonObject, _Layout) {
    let Container = document.createElement('li');

    for (let i = 0; i < _JsonObject.Parts.length; i ++) {
        Container.append(_JsonObject.Parts[i]);
    }

    Container.classList.add(_Layout);
    Container.style.gridTemplateColumns = _JsonObject.LayoutRatio;

    animation.playListAnimation();

    return Container;
}
module.exports.buildListItem = buildListItem;

// TODO: Remove because it is not being used
// eslint-disable-next-line no-unused-vars
function getListItemPart(_Container, _Position) {
    return _Container.children[_Position];
}

// ---------------------------------------------------------------------------------------------------------------------

function getImagePart(_Artwork, _FallbackArtwork) {
    let ImageElement = document.createElement('img');

    ImageElement.src = _Artwork;

    if (normalizeArtworkValue(_FallbackArtwork) !== null && normalizeArtworkValue(_FallbackArtwork) !== normalizeArtworkValue(_Artwork)) {
        ImageElement.dataset.fallbackArtwork = normalizeArtworkValue(_FallbackArtwork);
        ImageElement.onerror = function () {
            this.onerror = null;
            this.src = this.dataset.fallbackArtwork;
        };
    }

    return ImageElement;
}
module.exports.getImagePart = getImagePart;

function getBoldTextPart(_Text) {
    let TextElement = document.createElement('div');

    TextElement.innerHTML = global.sanitizeString(_Text);
    TextElement.classList.add('list-item-bold-text');

    return TextElement;
}
module.exports.getBoldTextPart = getBoldTextPart;

function getTextPart(_Text) {
    let TextElement = document.createElement('div');

    TextElement.innerHTML = global.sanitizeString(_Text);
    TextElement.classList.add('list-item-text');

    return TextElement;
}
module.exports.getTextPart = getTextPart;

function getDescriptionPart(_Icon, _Text) {
    let TextElement = document.createElement('div');

    TextElement.innerHTML = _Icon;
    TextElement.title = global.sanitizeString(_Text);
    TextElement.classList.add('list-item-description');
    TextElement.classList.add('list-item-icon');

    return TextElement;
}
module.exports.getDescriptionPart = getDescriptionPart;

function getSubTextPart(_Text) {
    let TextElement = document.createElement('div');

    TextElement.innerHTML = global.sanitizeString(_Text);
    TextElement.classList.add('list-item-sub-text');

    return TextElement;
}
module.exports.getSubTextPart = getSubTextPart;

function getFlagPart(_Text, _Color, _BackgroundColor) {
    let FlagElement = document.createElement('div');

    FlagElement.innerHTML = global.sanitizeString(_Text);
    FlagElement.style.color = _Color;
    FlagElement.style.backgroundColor = _BackgroundColor;
    FlagElement.classList.add('list-item-flag');

    return FlagElement;
}
module.exports.getFlagPart = getFlagPart;

function getTextButtonPart(_Text) {
    let ButtonElement = document.createElement('button');

    ButtonElement.text = global.sanitizeString(_Text);

    return ButtonElement;
}
module.exports.getTextButtonPart = getTextButtonPart;

function getIconButtonPart(_Icon) {
    let IconButtonElement = document.createElement('div');

    IconButtonElement.innerHTML = _Icon;
    IconButtonElement.classList.add('list-item-icon');
    IconButtonElement.onclick = function (event) {
        event.stopPropagation();

        if (event.target === this && this.firstElementChild !== null) {
            this.firstElementChild.click();
        }
    };

    return IconButtonElement;
}
module.exports.getIconButtonPart = getIconButtonPart;


/**
 *
 * @param {string} _Progress - value as string in percentage (0-100)
 * @returns {DOMElement}
 */
function getProgressPart(_Progress) {
    let ProgressElement = document.createElement('div');
    let Progress = document.createElement('div');

    ProgressElement.classList.add('list-item-progress-container');
    Progress.classList.add('list-item-progress');
    Progress.style.width = _Progress ? _Progress + '%' : '0%';

    ProgressElement.appendChild(Progress);

    return ProgressElement;
}
module.exports.getProgressPart = getProgressPart;

function rememberPodcastArtwork(channelName, artwork) {
    if (!channelName || !artwork || artwork === 'undefined') {
        return;
    }

    podcastArtworkCache.set(channelName, artwork);
}
module.exports.rememberPodcastArtwork = rememberPodcastArtwork;

// * ---------------------------------------------------------------------------------------------------------------------
// * MARK: NEW Render Section using Json2Html

/**
 * @param {object} _JsonData - Array of objects, keys used in template
 * @returns {DOMElement}
 */
function renderNewEpisodeItem(_JsonData) {
    const json2html = require('node-json2html');

    let html = json2html.render(_JsonData,
        {
            '<>': 'li',
            'class': 'card border-0 m-3 ${selected}',
            'aria-label': 'main-container',
            'style': 'background-color: var(--episode-item-bg-color)',
            'channel': '${channel}',
            'title': '${name}',
            'type': '${type}',
            'url': '${url}',
            'length': '${length}',
            'artworkUrl': '${artwork}',
            'episodeImagekUrl': '${episodeImagekUrl}',
            'html': [
                {
                    '<>': 'div', //* NOTE: Row #1
                    'class': 'd-flex flex-row p-3 pb-2',
                    'aria-label': 'main-layout',
                    'html': [
                        {
                            '<>': 'img',
                            'class': 'rounded shadow-sm',
                            'style': 'width: 55px; height: 55px',
                            'data-podcast-artwork': '${artwork}',
                            'src': (obj) => resolveEpisodeArtworkSource(obj),
                            'onerror': 'this.onerror=null; if (this.dataset.podcastArtwork) { this.src = this.dataset.podcastArtwork; }'
                        },
                        {
                            '<>': 'div',
                            'class': 'flex-fill px-3',
                            'aria-label': 'podcast-info',
                            'html': [
                                {
                                    '<>': 'div',
                                    'class': 'text-truncate fw-bold fs-6',
                                    'style': 'max-width: 450px',
                                    'text': '${name}'
                                },
                                {
                                    '<>': 'div',
                                    'class': 'fs-7 opacity-75',
                                    'html': [
                                        { '<>': 'i', 'class': 'bi bi-calendar-event pe-1' },
                                        { '<>': 'span', 'text': '${published}' }
                                    ]
                                },
                                {
                                    '<>': 'div',
                                    'class': 'fs-7',
                                    'text': '${channel}'
                                },
                                {
                                    '<>': 'div',
                                    'class': 'fs-7 opacity-75',
                                    'html': [
                                        { '<>': 'i', 'class': 'bi bi-stopwatch pe-1' },
                                        { '<>': 'span', 'text': '${duration}' }
                                    ]
                                }
                            ]
                        },
                        // TODO: display shownotes
                        // {
                        //     '<>': 'a',
                        //     'class': 'btn btn-primary',
                        //     'data-bs-toggle': 'collapse',
                        //     'href': '#collapseExample',
                        //     'role': 'button',
                        //     'aria-expanded': 'false',
                        //     'aria-controls': 'collapseExample',
                        //     'text': 'Desc'
                        // },
                        // {
                        //     '<>': 'div',
                        //     'id': 'collapseExample',
                        //     'class': 'collapse',
                        //     'html': '${description}'
                        // },
                        {
                            '<>': 'div',
                            'class': 'opacity-75 align-self-center px-3',
                            'aria-label': 'podcast-actions',
                            'html': [
                                // {
                                //     '<>': 'i',
                                //     'class': 'bi bi-info-circle fs-5 d-block'
                                // },
                                {
                                    '<>': 'i',
                                    'class': 'bi bi-trash3 fs-5 d-block',
                                    'title': '${deleteTitle}'
                                },
                                {
                                    '<>': 'i',
                                    'class': 'bi bi-plus-square fs-5 d-block',
                                    'title': '${addTitle}'
                                }
                            ]
                        }
                    ]
                },
                {
                    '<>': 'div', //* NOTE: Row #2
                    'class': 'd-flex flex-row',
                    'aria-label': 'podcast-progress',
                    'html': [
                        {
                            '<>': 'div',
                            'class': 'progress rounded-0',
                            'style': 'height: 8px; width: 100%; background-color: var(--progress-bg-color)!important; border-radius: 0 0 0.375rem 0.375rem!important;',
                            'role': 'progressbar',
                            'aria-valuemin': '0',
                            'aria-valuemax': '100',
                            'html': [
                                {
                                    '<>': 'div',
                                    'class': 'progress-bar',
                                    'style': 'width: ${progress}%; background-color: var(--progress-color)'

                                    // ProgressElement.classList.add('list-item-progress-container');
                                    // Progress.classList.add('list-item-progress');
                                    // Progress.style.width = _Progress ? _Progress + '%' : '0%';
                                }
                            ]
                        }
                    ]
                }
            ]
        }
    );

    const template = document.createElement('template');
    template.innerHTML = html.trim();

    let child = template.content.firstElementChild;

    // Action for list item: play expisode
    child.setAttribute('onclick', 'window.audioAPI.clickEpisode(this)');

    // Action to delete list item
    child.querySelector('.bi-trash3').setAttribute(
        'onclick',
        'event.stopPropagation(); window.episodeAPI.delete(this, 3)'
    );

    // Action to add episode to a playlist
    child.querySelector('.bi-plus-square').setAttribute(
        'onclick',
        'event.stopPropagation(); window.episodeAPI.add(this)'
    );

    return child;
}
module.exports.renderNewEpisodeItem = renderNewEpisodeItem;

function resolveEpisodeArtworkSource(obj) {
    const episodeArtwork = normalizeArtworkValue(obj.episodeImagekUrl);
    const podcastArtwork = resolvePodcastArtwork(obj);

    return episodeArtwork || podcastArtwork || '';
}

function resolvePodcastArtwork(obj) {
    const cacheArtwork = normalizeArtworkValue(podcastArtworkCache.get(obj.channel));
    if (cacheArtwork) {
        return cacheArtwork;
    }

    const directArtwork = normalizeArtworkValue(obj.artwork);
    if (directArtwork) {
        return directArtwork;
    }

    if (normalizeArtworkValue(obj.channel)) {
        const storedArtwork100 = normalizeArtworkValue(global.getValueFromFile(global.saveFilePath, 'artworkUrl100', 'collectionName', obj.channel));
        if (storedArtwork100) {
            return storedArtwork100;
        }

        const storedArtwork60 = normalizeArtworkValue(global.getValueFromFile(global.saveFilePath, 'artworkUrl60', 'collectionName', obj.channel));
        if (storedArtwork60) {
            return storedArtwork60;
        }
    }

    return '';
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

/**
 * @param {object} _JsonData - Array of objects, keys used in template
 * @returns {DOMElement}
 */
function renderNewSearchResultItem(_JsonData) {
    let html = json2html.render(_JsonData,
        {
            '<>': 'li',
            'class': 'card border-0 m-2',
            'aria-label': 'main-container',
            'style': 'background-color: var(--episode-item-bg-color)',
            'title': '${collectionName}',
            'artist': '${artistName}',
            'url': '${feedUrl}',
            'collectionId': '${collectionId}',
            'artworkUrl': '${artworkUrl100}',
            'html': [
                {
                    '<>': 'div',
                    'class': 'd-flex flex-row p-1',
                    'aria-label': 'main-layout',
                    'html': [
                        {
                            '<>': 'img',
                            'class': 'rounded shadow-sm',
                            'style': 'width: 92px; height: 92px',
                            'src': '${artworkUrl100}'
                        },
                        {
                            '<>': 'div',
                            'class': 'ps-3 pe-1 d-flex align-items-start flex-column',
                            'html': [
                                {
                                    '<>': 'i',
                                    'class': (obj, _) => {
                                        return (obj.isFullIcon)
                                            ? 'mb-auto ms-auto fs-4 bi bi-bookmark-heart-fill set-favorite'
                                            : 'mb-auto ms-auto fs-4 bi bi-bookmark-heart opacity-50';
                                    }
                                },
                                {
                                    '<>': 'div',
                                    'class': 'd-inline-block text-truncate fw-bold fs-6',
                                    'style': 'width: 190px',
                                    'text': '${collectionName}'
                                },
                                {
                                    '<>': 'div',
                                    'class': 'd-inline-block text-truncate fs-7',
                                    'style': 'width: 190px',
                                    'text': '${artistName}'
                                }
                            ]
                        }
                    ]
                }
            ]
        }
    );

    const template = document.createElement('template');
    template.innerHTML = html.trim();

    let child = template.content.firstElementChild;
    let favoriteIcon = child.querySelector('.set-favorite') || child.querySelector('.bi-bookmark-heart');

    if (favoriteIcon !== null) {
        favoriteIcon.setAttribute('title', getFavoriteTooltip(favoriteIcon.classList.contains('set-favorite')));
    }

    // Action to subscribe to the Podcast
    child.querySelector('.bi-bookmark-heart')?.setAttribute(
        'onclick',
        `window.navAPI.subscribePodcast(
            this,
            "${_JsonData.artistName}",
            "${_JsonData.collectionName}",
            "${_JsonData.artworkUrl30}",
            "${_JsonData.artworkUrl60}",
            "${_JsonData.artworkUrl100}",
            "${_JsonData.feedUrl}",
            "${_JsonData.collectionId}"
        )`
    );

    // TODO: Action to unsubscribe to the Podcast
    // child.querySelector('.bi-bookmark-heart-fill')?.setAttribute(
    //   'onclick',
    //   'window.navAPI.subscribePodcast(this)'
    // )

    return child;
}
module.exports.renderNewSearchResultItem = renderNewSearchResultItem;
