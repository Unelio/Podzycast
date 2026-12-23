'use strict';

const global = require('../helper/helper_global');
const animation = require('../domain/animation.js');
const { translateSync } = require('../helper/i18n');

const podcastArtworkCache = new Map();
let descriptionTooltipId = 0;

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

/**
 * LIST ITEM PARTS
 */

function getImagePart(_Artwork, _FallbackArtwork) {
    let ImageElement = document.createElement('img');

    setImageArtwork(ImageElement, _Artwork, _FallbackArtwork);

    return ImageElement;
}
module.exports.getImagePart = getImagePart;

function setImageArtwork(image, artwork, fallbackArtwork) {
    const darkMode = global.getPreference('darkmode', false) === true ||
        (global.getPreference('lightmode', false) !== true && window.matchMedia('(prefers-color-scheme: dark)').matches);
    const placeholder = darkMode ? './img/podzycast-placeholder-light.png' : './img/podzycast-placeholder-dark.png';
    const candidates = [...new Set([artwork, fallbackArtwork, placeholder].map(normalizeArtworkValue).filter(Boolean))];
    let index = 0;

    image.onerror = function () {
        index++;
        if (index < candidates.length) {
            this.src = candidates[index];
        } else {
            this.onerror = null;
        }
    };
    image.src = candidates[index];
}
module.exports.setImageArtwork = setImageArtwork;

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
    const tooltip = document.createElement('div');
    const content = document.createElement('div');

    content.innerHTML = typeof _Text === 'string' ? _Text : '';
    content.querySelectorAll('script, style').forEach((element) => element.remove());
    content.querySelectorAll('br').forEach((element) => element.replaceWith('\n'));
    content.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote').forEach((element) => {
        element.append('\n');
    });

    TextElement.innerHTML = _Icon;
    TextElement.classList.add('list-item-description');
    TextElement.classList.add('list-item-icon');
    TextElement.tabIndex = 0;
    TextElement.setAttribute('role', 'button');
    TextElement.setAttribute('aria-label', translateSync('Description'));

    tooltip.id = `episode-description-${++descriptionTooltipId}`;
    tooltip.classList.add('episode-description-tooltip');
    tooltip.setAttribute('role', 'tooltip');
    tooltip.setAttribute('popover', 'manual');
    tooltip.textContent = content.textContent.replace(/\r\n?/g, '\n')
        .replace(/[^\S\n]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    TextElement.setAttribute('aria-describedby', tooltip.id);
    TextElement.append(tooltip);

    function showDescription() {
        if (!tooltip.matches(':popover-open')) {
            tooltip.showPopover();
        }

        const anchor = TextElement.getBoundingClientRect();
        const box = tooltip.getBoundingClientRect();
        const left = Math.max(8, Math.min(anchor.left, window.innerWidth - box.width - 8));
        const top = anchor.bottom + box.height <= window.innerHeight - 8
            ? anchor.bottom
            : Math.max(8, anchor.top - box.height);
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
    }

    function hideDescription() {
        if (tooltip.matches(':popover-open')) {
            tooltip.hidePopover();
        }
    }

    TextElement.addEventListener('mouseenter', showDescription);
    TextElement.addEventListener('mouseleave', () => {
        if (document.activeElement !== TextElement) hideDescription();
    });
    TextElement.addEventListener('focus', showDescription);
    TextElement.addEventListener('blur', () => {
        if (!TextElement.matches(':hover')) hideDescription();
    });
    TextElement.addEventListener('click', (event) => event.stopPropagation());
    TextElement.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') {
            hideDescription();
            event.stopPropagation();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            tooltip.scrollTop += event.key === 'ArrowDown' ? 40 : -40;
            event.preventDefault();
            event.stopPropagation();
        } else if (event.key === 'Enter' || event.key === ' ') {
            showDescription();
            event.preventDefault();
            event.stopPropagation();
        }
    });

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

/**
 * MARK: NEW Render Section using Json2Html
 */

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
                            'alt': ''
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
                        {
                            '<>': 'div',
                            'class': 'opacity-75 align-self-center px-3',
                            'aria-label': 'podcast-actions',
                            'html': [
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
    const episode = _JsonData[0];
    const podcastArtwork = resolvePodcastArtwork(episode);
    child.setAttribute('artworkUrl', podcastArtwork);
    child.setAttribute('episodeImagekUrl', normalizeArtworkValue(episode.episodeImagekUrl) || '');
    child.setAttribute('description', episode.description || '');
    child.setAttribute('duration', episode.rawDuration || '');
    child.setAttribute('published', episode.rawPublished || '');
    setImageArtwork(child.querySelector('img'), episode.episodeImagekUrl, podcastArtwork);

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

function resolvePodcastArtwork(obj) {
    const directArtwork = normalizeArtworkValue(obj.artwork);
    if (directArtwork) {
        return directArtwork;
    }

    const cacheArtwork = normalizeArtworkValue(podcastArtworkCache.get(obj.channel));
    if (cacheArtwork) {
        return cacheArtwork;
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
module.exports.resolvePodcastArtwork = resolvePodcastArtwork;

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

    return child;
}
module.exports.renderNewSearchResultItem = renderNewSearchResultItem;
