document.addEventListener('DOMContentLoaded', async function () {
    const slidesRoot = document.getElementById('slidesRoot');
    const modalOverlay = document.getElementById('modalOverlay');
    const modalClose = document.querySelector('.modal-close');
    const modalTitle = document.getElementById('modalTitle');
    const modalContent = document.getElementById('modalContent');
    const tabButtons = document.querySelectorAll('.tab-button');
    const modalHeader = document.querySelector('.modal-header');
    const searchInput = document.querySelector('.slide-search');
    const figuresBtn = document.getElementById('figuresBtn');
    const figuresOverlay = document.getElementById('figuresOverlay');
    const figuresClose = document.getElementById('figuresClose');
    const figuresList = document.getElementById('figuresList');

    let slidesData = [];
    let figuresData = null;
    let swiper = null;
    let currentYearId = null;
    const yearCache = {};
    const sliderViewport = document.querySelector('.tranding-slider');
    const FALLBACK_IMAGE = '/img/logo1.png';
    let sliderScale = 1;
    const minSliderScale = 0.4;
    const sliderScaleStep = 0.08;
    let isSliderHovered = false;
    let pinchStartDistance = null;
    let pinchStartScale = 1;

    try {
        const response = await fetch('/data/slides.json');
        slidesData = await response.json();
        renderSlides(slidesData);
        initSwiper();
        bindEvents();
        initSliderWheelBehavior();
        history.replaceState({ deepLink: false }, '', window.location.pathname + window.location.search + window.location.hash);

        if (window.location.hash) {
            const legacyRedirectTarget = await redirectLegacyHashToStaticPath();
            if (legacyRedirectTarget) {
                window.location.replace(legacyRedirectTarget);
                return;
            }
        }

        const routeParam = new URLSearchParams(window.location.search).get('route');
        if (routeParam) {
            const normalizedRoute = (routeParam.startsWith('/') ? routeParam : '/' + routeParam)
                .replace(/\/+/g, '/');
            history.replaceState({ deepLink: false }, '', normalizedRoute);
        }

        const currentPath = window.location.pathname;
        const isYearStaticRoute = /^\/\d+(?:\/[^/]+)?\/?$/.test(currentPath);
        if (routeParam || isYearStaticRoute) {
            handleDeepLink(true);
        }
        window.addEventListener('hashchange', function () { handleDeepLink(true); });
        window.addEventListener('popstate', handlePopState);
    } catch (error) {
        console.error('Не удалось загрузить data/slides.json. Запустите через Live Server.', error);
    }

    function toRootPath(path) {
        const raw = String(path || '').trim();
        if (!raw) return raw;
        if (/^(https?:)?\/\//i.test(raw)) return raw;
        if (raw.startsWith('/')) return raw;
        return '/' + raw.replace('\\', '/').replace(/^\.\//, '');
    }

    function normalizeImageSource(src) {
        const raw = String(src || '').trim();
        if (!raw || raw === '--') return FALLBACK_IMAGE;
        if (/^(https?:)?\/\//i.test(raw) || raw.startsWith('data:') || raw.startsWith('blob:')) return raw;
        return toRootPath(raw);
    }

    function renderSlides(slides) {
        slidesRoot.innerHTML = slides.map(function (slide) {
            const lockedClass = slide.locked ? ' no-click' : '';
            const lockIcon = slide.locked ? '<span class="lock-icon">&#x1F512;</span>' : '';
            const imageSrc = normalizeImageSource(slide.image);
            return (
                '<div class="swiper-slide tranding-slide' + lockedClass + '" data-year-id="' + slide.id + '" data-tag="' + slide.tag + '">' +
                '<img loading="lazy" src="' + imageSrc + '" alt="' + escapeAttr(slide.label) + '" onerror="this.onerror=null;this.src=\'' + FALLBACK_IMAGE + '\';">' +
                '<div class="tranding-slide-content">' +
                '<div class="tranding-slide-content-bottom">' +
                '<h2 class="event-name">' + escapeHtml(slide.label) + '</h2>' +
                '<h3>' + escapeHtml(slide.century) + '</h3>' +
                lockIcon +
                '</div></div></div>'
            );
        }).join('');
    }

    function initSwiper() {
        const defaultSlideIndex = Math.floor(Math.random() * slidesData.length);
        const isMobile = window.matchMedia('(max-width: 768px)').matches;

        swiper = new Swiper('.tranding-slider', {
            effect: isMobile ? 'slide' : 'coverflow',
            grabCursor: true,
            centeredSlides: true,
            initialSlide: defaultSlideIndex >= 0 ? defaultSlideIndex : 0,
            slidesPerView: 'auto',
            speed: isMobile ? 380 : 650,
            threshold: 8,
            touchRatio: 1,
            resistanceRatio: 0.7,
            allowTouchMove: true,
            followFinger: true,
            shortSwipes: true,
            longSwipes: true,
            longSwipesMs: 220,
            touchReleaseOnEdges: true,
            navigation: {
                nextEl: '.slide-arrow-next',
                prevEl: '.slide-arrow-prev'
            },
            // один свайп листает один год: без инерции свободной прокрутки
            slidesPerGroup: 1,
            longSwipesRatio: 0.3,
            coverflowEffect: {
                rotate: 50,
                stretch: 0,
                depth: 100,
                modifier: 1,
                slideShadows: false
            }
        });

        // Телефон: чем длиннее и резче свайп, тем больше годов он пролистывает
        if (isMobile) {
            let startIndex = 0;
            let startTime = 0;
            swiper.on('touchStart', function (sw) {
                startIndex = sw.activeIndex;
                startTime = Date.now();
            });
            swiper.on('touchEnd', function (sw) {
                const diff = sw.touches.diff || 0;
                const distance = Math.abs(diff);
                if (distance < 30 || !sw.isHorizontal()) return;
                const speed = distance / Math.max(Date.now() - startTime, 1); // px/мс
                const byLength = Math.max(1, Math.round(distance / 90));
                const boost = speed > 1.8 ? 3 : speed > 0.9 ? 2 : 1;
                const count = Math.min(10, byLength * boost);
                const from = startIndex;
                // после того как Swiper сам закончит обработку касания
                setTimeout(function () {
                    sw.slideTo(from + (diff < 0 ? count : -count), 350 + count * 50);
                }, 0);
                sw.touches.diff = 0;
            });
        }

        swiper.on('slideChange', updateSlideSideClasses);
        updateSlideSideClasses();

        const prevArrow = document.querySelector('.slide-arrow-prev');
        const nextArrow = document.querySelector('.slide-arrow-next');
        if (prevArrow) {
            prevArrow.addEventListener('click', function () {
                if (swiper) swiper.slidePrev();
            });
        }
        if (nextArrow) {
            nextArrow.addEventListener('click', function () {
                if (swiper) swiper.slideNext();
            });
        }

        swiper.on('click', function (_swiperInstance, event) {
            const clickedSlide = event.target.closest('.swiper-slide');
            if (!clickedSlide) return;
            if (clickedSlide.classList.contains('no-click')) return;

            const slideIndex = Array.from(document.querySelectorAll('.swiper-slide')).indexOf(clickedSlide);
            if (!clickedSlide.classList.contains('swiper-slide-active')) {
                swiper.slideTo(slideIndex);
                return;
            }

            const yearId = clickedSlide.getAttribute('data-year-id');
            if (!yearId) return;

            navigateToEvent(yearId, 1, 0, false);
        });
    }
    function initSliderWheelBehavior() {
        if (!sliderViewport) return;

        function applySliderScale() {
            sliderViewport.style.setProperty('--slider-scale', sliderScale.toFixed(3));
        }

        function clampScale(value) {
            return Math.min(1, Math.max(minSliderScale, value));
        }

        function getTouchDistance(touches) {
            if (touches.length < 2) return 0;
            const firstTouch = touches[0];
            const secondTouch = touches[1];
            const dx = secondTouch.clientX - firstTouch.clientX;
            const dy = secondTouch.clientY - firstTouch.clientY;
            return Math.hypot(dx, dy);
        }

        sliderViewport.addEventListener('mouseenter', function () {
            isSliderHovered = true;
        });

        sliderViewport.addEventListener('mouseleave', function () {
            isSliderHovered = false;
        });

        sliderViewport.addEventListener('wheel', function (event) {
            if (!isSliderHovered) return;

            const delta = event.deltaY || event.wheelDelta;
            if (delta > 0) {
                event.preventDefault();
                sliderScale = clampScale(sliderScale - sliderScaleStep);
                applySliderScale();
            } else if (delta < 0) {
                event.preventDefault();
                sliderScale = clampScale(sliderScale + sliderScaleStep);
                applySliderScale();
            }
        }, { passive: false });

        sliderViewport.addEventListener('touchstart', function (event) {
            if (event.touches.length === 2) {
                pinchStartDistance = getTouchDistance(event.touches);
                pinchStartScale = sliderScale;
                event.preventDefault();
            }
        }, { passive: false });

        sliderViewport.addEventListener('touchmove', function (event) {
            if (event.touches.length !== 2 || pinchStartDistance === null) return;

            event.preventDefault();
            const currentDistance = getTouchDistance(event.touches);
            const ratio = currentDistance / pinchStartDistance;
            sliderScale = clampScale(pinchStartScale * ratio);
            applySliderScale();
        }, { passive: false });

        sliderViewport.addEventListener('touchend', function (event) {
            if (event.touches.length < 2) {
                pinchStartDistance = null;
            }
        }, { passive: false });

        sliderViewport.addEventListener('touchcancel', function () {
            pinchStartDistance = null;
        });

        applySliderScale();
    }

    function updateSlideSideClasses() {
        if (!swiper) return;

        const slides = Array.from(document.querySelectorAll('.tranding-slide'));
        const activeIndex = swiper.activeIndex;
        const frontRange = 2;

        slides.forEach(function (slide, index) {
            slide.classList.remove('tranding-slide-left', 'tranding-slide-right', 'tranding-slide-front');

            if (index < activeIndex) {
                slide.classList.add('tranding-slide-left');
            } else if (index > activeIndex) {
                slide.classList.add('tranding-slide-right');
            }

            if (index >= activeIndex - frontRange && index <= activeIndex + frontRange) {
                slide.classList.add('tranding-slide-front');
            }
        });
    }
    async function openModal(yearId, slideName) {
        const slide = slidesData.find(function (s) { return s.id === yearId; });
        if (!slide || !slide.content) return;

        try {
            const yearData = await loadYear(yearId);
            currentYearId = yearId;
            modalTitle.textContent = 'Подробности о ' + slideName;
            modalContent.innerHTML = renderYearContent(yearId, yearData);
            resetTabState();
            setActiveTab(1);
            modalOverlay.classList.add('active');
            document.body.style.overflow = 'hidden';
            modalHeader.style.paddingLeft = '20px';
            updateStructuredData(yearId, 1, 0, yearData);
            updateDeepLink(yearId, 1, 0);
            updatePageTitle(yearId, 1, 0);
        } catch (error) {
            console.error('Ошибка загрузки года ' + yearId, error);
        }
    }

    async function loadYear(yearId) {
        if (yearCache[yearId]) return yearCache[yearId];
        const slide = slidesData.find(function (s) { return s.id === yearId; });
        const response = await fetch(toRootPath(slide.content));
        const data = await response.json();
        yearCache[yearId] = data;
        return data;
    }

    async function loadYearIfAvailable(yearId) {
        if (yearCache[yearId]) return yearCache[yearId];
        const slide = slidesData.find(function (s) { return s.id === yearId; });
        if (!slide || !slide.content) return null;
        try {
            return await loadYear(yearId);
        } catch (error) {
            return null;
        }
    }

    function renderYearContent(yearId, yearData) {
        return (
            renderArticlesTab(yearId, 1, yearData.tabs.world) +
            renderArticlesTab(yearId, 2, yearData.tabs.russia) +
            renderGalleryTab(yearId, 3, yearData.tabs.gallery)
        );
    }

    function getTabData(yearData, tabNum) {
        if (!yearData || !yearData.tabs) return null;
        if (tabNum === 2) return yearData.tabs.russia;
        if (tabNum === 3) return yearData.tabs.gallery;
        return yearData.tabs.world;
    }

    function getArticleTitle(yearData, tabNum, articleIndex) {
        const tabData = getTabData(yearData, tabNum);
        if (!tabData || !tabData.articles || articleIndex <= 0) return '';
        const article = tabData.articles[articleIndex - 1];
        return (article && (article.button || article.title || article.caption || '')) || '';
    }

    function updatePageTitle(yearId, tabNum, articleIndex, articleTitle) {
        let title = 'theХистори';
        if (yearId) {
            title += ' | ' + yearId;
            if (articleIndex && articleIndex > 0) {
                title += ' | ' + (articleTitle || 'Событие ' + articleIndex);
            } else if (tabNum === 2) {
                title += ' | Россия';
            } else if (tabNum === 3) {
                title += ' | Галерея';
            }
        }
        document.title = title;
    }

    function updateStructuredData(yearId, tabNum, articleIndex, yearData) {
        const existingScript = document.querySelector('script[data-schema="year-page"]');
        if (existingScript) {
            existingScript.remove();
        }

        if (!yearId || !yearData) return;

        const slide = slidesData.find(function (s) { return String(s.id) === String(yearId); });
        const baseUrl = 'https://thehistory.pro/';
        const pageUrl = baseUrl + 'years/' + encodeURIComponent(String(yearId)) + '/';
        const article = (articleIndex && articleIndex > 0 && tabNum)
            ? getTabData(yearData, tabNum)?.articles?.[articleIndex - 1]
            : null;

        const publisher = {
            '@type': 'Organization',
            name: 'theХистори',
            url: baseUrl,
            logo: 'https://thehistory.pro/img/logo1.png'
        };

        const defaultDescription = 'История и ключевые события ' + String(yearId) + ' года на theХистори.';
        const articleDescription = article && Array.isArray(article.body)
            ? article.body.join(' ').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220)
            : defaultDescription;

        let schema = {
            '@context': 'https://schema.org',
            '@type': 'WebPage',
            name: slide ? (slide.label + ' — theХистори') : 'theХистори',
            url: pageUrl,
            isPartOf: {
                '@type': 'WebSite',
                name: 'theХистори',
                url: baseUrl
            },
            publisher: publisher,
            description: defaultDescription,
            image: slide && slide.image ? 'https://thehistory.pro/' + slide.image.replace('\\', '/') : 'https://thehistory.pro/img/logo1.png'
        };

        if (article && article.title) {
            const articleImage = article.image && article.image.src
                ? 'https://thehistory.pro/' + article.image.src.replace('\\', '/')
                : 'https://thehistory.pro/img/logo1.png';

            schema = {
                '@context': 'https://schema.org',
                '@type': 'Article',
                headline: article.title,
                name: article.title,
                description: articleDescription,
                url: pageUrl,
                image: articleImage,
                author: publisher,
                publisher: publisher,
                mainEntityOfPage: {
                    '@type': 'WebPage',
                    '@id': pageUrl
                },
                about: {
                    '@type': 'Event',
                    name: article.title,
                    startDate: String(yearId)
                }
            };
        }

        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.dataset.schema = 'year-page';
        script.textContent = JSON.stringify(schema, null, 2);
        document.head.appendChild(script);
    }

    function renderArticlesTab(yearId, tabNum, tabData) {
        const tabId = 'slide' + yearId + '-tab' + tabNum;
        let html = '<div class="tab-content" id="' + tabId + '">';

        if (tabData.intro) {
            html += tabData.intro;
        }

        if (tabData.articles && tabData.articles.length) {
            html += '<div class="multi-buttons">';
            tabData.articles.forEach(function (article, index) {
                const moreId = tabId + '-more' + (index + 1);
                html += '<button class="tab-more-button" data-more-id="' + moreId + '">' +
                    escapeHtml(article.button) + '</button>';
            });
            html += '</div>';

            tabData.articles.forEach(function (article, index) {
                html += renderArticle(tabId, index + 1, article);
            });
        }

        html += '</div>';
        return html;
    }

    function resolveTabNum(tab) {
        if (tab === 'russia' || tab === 2 || tab === '2') return 2;
        if (tab === 'gallery' || tab === 3 || tab === '3') return 3;
        return 1;
    }

    function renderArticleLinks(links) {
        if (!links || !links.length) return '';

        let html = '<div class="event-links">';
        links.forEach(function (link) {
            const tabNum = resolveTabNum(link.tab);
            const articleNum = link.article || 1;
            const label = link.label || (link.year + ' — событие ' + articleNum);
            html += '<button type="button" class="header-btn event-link-btn"' +
                ' data-year="' + escapeAttr(String(link.year)) + '"' +
                ' data-tab="' + tabNum + '"' +
                ' data-article="' + articleNum + '">' +
                escapeHtml(label) + '</button>';
        });
        html += '</div>';
        return html;
    }

    function renderArticle(tabId, index, article) {
        const moreId = tabId + '-more' + index;
        const linksHtml = renderArticleLinks(article.links);
        let html = '<div class="tab-more-content" id="' + moreId + '">';
        html += '<button class="tab-back-button"><ion-icon name="arrow-back"></ion-icon></button>';

        const hasRichLayout = article.title || article.image;
        if (hasRichLayout) {
            html += '<div class="content-with-image"><div class="content-text">';
            if (article.title) {
                html += '<h2>' + escapeHtml(article.title) + '</h2>';
            }
            article.body.forEach(function (p) { html += p; });
            html += linksHtml;
            html += '</div>';
            if (article.image) {
                const imageSrc = normalizeImageSource(article.image.src);
                html += '<div class="content-image"><img loading="lazy" src="' + imageSrc +
                    '" alt="' + escapeAttr(article.image.alt) + '" onerror="this.onerror=null;this.src=\'' + FALLBACK_IMAGE + '\';"></div>';
            }
            html += '</div>';
        } else {
            article.body.forEach(function (p) { html += p; });
            html += linksHtml;
        }

        html += '</div>';
        return html;
    }

    function openArticleInModal(tabNum, articleIndex, articleTitle) {
        const tabId = 'slide' + currentYearId + '-tab' + tabNum;
        const tabContent = document.getElementById(tabId);
        const moreId = tabId + '-more' + articleIndex;

        resetTabState();
        setActiveTab(tabNum);

        if (tabContent) {
            const mainText = tabContent.querySelector(':scope > p');
            if (mainText) mainText.style.display = 'none';
            const buttonsContainer = tabContent.querySelector('.multi-buttons');
            if (buttonsContainer) buttonsContainer.style.display = 'none';
        }

        const target = document.getElementById(moreId);
        if (target) {
            target.classList.add('active');
            modalHeader.style.paddingLeft = '60px';
            const contentText = target.querySelector('.content-text');
            if (contentText) contentText.scrollTop = 0;
        }

        updatePageTitle(currentYearId, tabNum, articleIndex, articleTitle);
    }

    async function navigateToEvent(yearId, tabNum, articleIndex, replaceStateFlag) {
        yearId = String(yearId);
        const slide = slidesData.find(function (s) { return s.id === yearId; });
        if (!slide || !slide.content) return;

        try {
            const yearData = await loadYear(yearId);
            currentYearId = yearId;
            modalTitle.textContent = 'Подробности о ' + slide.label;
            modalContent.innerHTML = renderYearContent(yearId, yearData);
            modalOverlay.classList.add('active');
            document.body.style.overflow = 'hidden';
            modalHeader.style.paddingLeft = '20px';

            if (articleIndex && articleIndex > 0) {
                const articleTitle = getArticleTitle(yearData, tabNum, articleIndex);
                openArticleInModal(tabNum, articleIndex, articleTitle);
                updateStructuredData(yearId, tabNum, articleIndex, yearData);
            } else {
                resetTabState();
                setActiveTab(tabNum);
                updatePageTitle(yearId, tabNum, 0);
                updateStructuredData(yearId, tabNum, 0, yearData);
            }

            const slideIndex = slidesData.findIndex(function (s) { return s.id === yearId; });
            if (swiper && slideIndex >= 0) swiper.slideTo(slideIndex);

            updateDeepLink(yearId, tabNum, articleIndex, replaceStateFlag);
        } catch (error) {
            console.error('Ошибка перехода к событию ' + yearId, error);
        }
    }

    function renderGalleryTab(yearId, tabNum, gallery) {
        const tabId = 'slide' + yearId + '-tab' + tabNum;
        const isMobile = window.matchMedia('(max-width: 768px)').matches;
        let html = '<div class="tab-content" id="' + tabId + '"><div class="photo-gallery">';
        gallery.forEach(function (item) {
            const sizeClass = item.size && !isMobile ? ' photo-card--' + item.size : '';
            const caption = item.caption ? item.caption : item.alt ? item.alt : '';
            const imageSrc = normalizeImageSource(item.src);
            html += '<div class="photo-card' + sizeClass + '"><img loading="lazy" src="' + imageSrc +
                '" alt="' + escapeAttr(item.alt) + '" onerror="this.onerror=null;this.src=\'' + FALLBACK_IMAGE + '\';">';
            if (caption) {
                html += '<div class="photo-caption">' + escapeHtml(caption) + '</div>';
            }
            html += '</div>';
        });
        html += '</div></div>';
        return html;
    }

    function resetTabState() {
        modalContent.querySelectorAll('.tab-content').forEach(function (content) {
            content.classList.remove('active');
            content.querySelectorAll('.tab-more-content').forEach(function (more) {
                more.classList.remove('active');
            });
            const mainText = content.querySelector(':scope > p');
            if (mainText) mainText.style.display = 'block';
            const buttonsContainer = content.querySelector('.multi-buttons');
            if (buttonsContainer) buttonsContainer.style.display = 'grid';
        });
    }

    function setActiveTab(tabNum) {
        tabButtons.forEach(function (button, index) {
            const tabId = 'slide' + currentYearId + '-tab' + (index + 1);
            button.setAttribute('data-tab', tabId);
            button.classList.toggle('active', index === tabNum - 1);
        });
        const activeTab = document.getElementById('slide' + currentYearId + '-tab' + tabNum);
        if (activeTab) activeTab.classList.add('active');
    }

    function resetTabContent(tabContent) {
        tabContent.querySelectorAll('.tab-more-content').forEach(function (more) {
            more.classList.remove('active');
        });
        const mainText = tabContent.querySelector(':scope > p');
        if (mainText) mainText.style.display = 'block';
        const buttonsContainer = tabContent.querySelector('.multi-buttons');
        if (buttonsContainer) buttonsContainer.style.display = 'grid';
    }

    function closeModal(pushHistory) {
        if (pushHistory instanceof Event) pushHistory = false;
        modalOverlay.classList.remove('active');
        document.body.style.overflow = '';
        currentYearId = null;
        document.title = 'theХистори';

        const isYearDeepLink = /^\/\d+(?:\/[^/]+)?\/?$/.test(window.location.pathname);
        const cleanedUrl = window.location.pathname + window.location.search;

        if (isYearDeepLink) {
            history.pushState({ deepLink: false }, '', '/');
            return;
        }

        if (pushHistory === true) {
            history.pushState({ deepLink: false }, '', cleanedUrl);
        } else {
            history.replaceState({ deepLink: false }, '', cleanedUrl);
        }
    }

    function slugifyPathText(value) {
        const input = String(value || '').trim();
        if (!input) return 'event';

        const mapping = {
            'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'e', 'ж': 'zh', 'з': 'z',
            'и': 'i', 'й': 'i', 'к': 'k', 'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r',
            'с': 's', 'т': 't', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'c', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch',
            'ы': 'y', 'э': 'e', 'ю': 'yu', 'я': 'ya', 'ъ': '', 'ь': ''
        };

        const lowered = input.toLowerCase();
        const transliterated = Array.from(lowered).map(function (char) {
            return mapping[char] || char;
        }).join('');

        return transliterated
            .replace(/[^a-z0-9\s-]/g, '')
            .replace(/\s+/g, '-')
            .replace(/-+/g, '-')
            .replace(/^-|-$/g, '') || 'event';
    }

    function getArticleSlug(yearId, tabNum, articleIndex) {
        if (!yearId || !articleIndex || articleIndex <= 0) return null;

        const data = yearCache[yearId];
        if (!data || !data.tabs) return null;

        const article = getTabData(data, tabNum)?.articles?.[articleIndex - 1];
        if (!article) return null;

        const slugSource = article.button || article.title || 'event';
        return slugifyPathText(slugSource);
    }

    function updateDeepLink(yearId, tabNum, articleIndex, replaceStateFlag) {
        if (!yearId) return;

        const yearPath = '/' + String(yearId) + '/';
        const articleSlug = getArticleSlug(String(yearId), tabNum || 1, articleIndex || 0);
        const newUrl = articleSlug ? yearPath + articleSlug + '/' : yearPath;
        const state = {
            deepLink: true,
            yearId: String(yearId),
            tabNum: tabNum || 1,
            articleIndex: typeof articleIndex === 'number' ? articleIndex : 0
        };

        if (replaceStateFlag) {
            history.replaceState(state, '', newUrl);
        } else {
            history.pushState(state, '', newUrl);
        }
    }

    async function parseDeepLinkHash() {
        const pathMatch = window.location.pathname.match(/^\/(\d+)(?:\/([^/]+))?\/?$/);
        if (pathMatch) {
            const yearId = pathMatch[1];
            const articleSlug = pathMatch[2] || null;
            let articleIndex = 0;
            let tabNum = 1;

            if (articleSlug) {
                const data = await loadYearIfAvailable(yearId);
                if (data && data.tabs) {
                    const allArticles = [].concat(
                        (data.tabs.world && data.tabs.world.articles ? data.tabs.world.articles : []),
                        (data.tabs.russia && data.tabs.russia.articles ? data.tabs.russia.articles : [])
                    );
                    const matchIndex = allArticles.findIndex(function (article) {
                        const buttonText = article.button || article.title || '';
                        return slugifyPathText(buttonText) === articleSlug;
                    });
                    if (matchIndex >= 0) {
                        articleIndex = matchIndex + 1;
                        tabNum = matchIndex < (data.tabs.world && data.tabs.world.articles ? data.tabs.world.articles.length : 0)
                            ? 1
                            : 2;
                    }
                }
            }

            const urlParams = new URLSearchParams(window.location.search);
            const tab = urlParams.get('tab');
            if (tab) tabNum = resolveTabNum(tab);

            return {
                yearId,
                tabNum,
                articleIndex
            };
        }

        const rawHash = window.location.hash.replace(/^#/, '');
        if (!rawHash) return {};

        let yearId = null;
        let tab = null;
        let article = null;

        if (rawHash.includes('=') || rawHash.includes('&')) {
            const params = new URLSearchParams(rawHash);
            yearId = params.get('year') || params.get('id') || rawHash;
            tab = params.get('tab');
            if (tab === '3') tab = 'gallery';
            article = params.get('article');
        } else {
            const segments = rawHash.split('/').filter(Boolean);
            yearId = segments[0] || null;

            if (segments.length >= 2) {
                const secondSegment = segments[1];
                if (/^\d+$/.test(secondSegment)) {
                    article = secondSegment;
                } else {
                    const data = await loadYearIfAvailable(yearId);
                    let matchedArticleIndex = 0;
                    let matchedTabNum = 1;

                    if (data && data.tabs) {
                        const allArticles = [].concat(
                            (data.tabs.world && data.tabs.world.articles ? data.tabs.world.articles : []),
                            (data.tabs.russia && data.tabs.russia.articles ? data.tabs.russia.articles : [])
                        );
                        const matchIndex = allArticles.findIndex(function (articleData) {
                            const buttonText = articleData.button || articleData.title || '';
                            return slugifyPathText(buttonText) === secondSegment;
                        });

                        if (matchIndex >= 0) {
                            matchedArticleIndex = matchIndex + 1;
                            matchedTabNum = matchIndex < (data.tabs.world && data.tabs.world.articles ? data.tabs.world.articles.length : 0)
                                ? 1
                                : 2;
                        }
                    }

                    if (matchedArticleIndex > 0) {
                        return {
                            yearId,
                            tabNum: matchedTabNum,
                            articleIndex: matchedArticleIndex
                        };
                    }

                    tab = secondSegment;
                    if (tab === '3') tab = 'gallery';
                    if (segments.length >= 3 && /^\d+$/.test(segments[2])) {
                        article = segments[2];
                    }
                }
            }
        }

        return {
            yearId,
            tabNum: resolveTabNum(tab || 1),
            articleIndex: article ? parseInt(article, 10) || 0 : 0
        };
    }

    async function redirectLegacyHashToStaticPath() {
        const rawHash = window.location.hash.replace(/^#/, '').trim();
        if (!rawHash) return null;

        const legacySegments = rawHash.split('/').filter(Boolean);
        if (!legacySegments.length) return null;

        const yearId = legacySegments[0];
        if (!/^\d+$/.test(String(yearId))) return null;

        let tabNum = 1;
        let articleIndex = 0;
        if (legacySegments.length >= 2) {
            const second = legacySegments[1];
            if (/^\d+$/.test(second)) {
                articleIndex = parseInt(second, 10) || 0;
            } else {
                tabNum = resolveTabNum(second);
                if (legacySegments.length >= 3 && /^\d+$/.test(legacySegments[2])) {
                    articleIndex = parseInt(legacySegments[2], 10) || 0;
                }
            }
        }

        const data = await loadYearIfAvailable(yearId);
        if (!data || !data.tabs) return '/' + String(yearId) + '/';

        const targetPath = '/' + String(yearId) + '/';
        if (!articleIndex || articleIndex <= 0) return targetPath;

        const article = getTabData(data, tabNum)?.articles?.[articleIndex - 1];
        if (!article) return targetPath;

        const slug = slugifyPathText(article.button || article.title || 'event');
        return targetPath + slug + '/';
    }

    async function handleDeepLink(replaceHistory) {
        const { yearId, tabNum, articleIndex } = await parseDeepLinkHash();
        if (!yearId) return;

        const slideIndex = slidesData.findIndex(function (slide) { return slide.id === yearId; });
        if (slideIndex === -1) return;

        if (swiper) swiper.slideTo(slideIndex);
        if (slidesData[slideIndex].locked) return;
        navigateToEvent(yearId, tabNum, articleIndex, replaceHistory);
    }

    function handlePopState(event) {
        const state = event.state;
        if (state && state.deepLink) {
            if (swiper) {
                const slideIndex = slidesData.findIndex(function (slide) { return slide.id === state.yearId; });
                if (slideIndex >= 0) swiper.slideTo(slideIndex);
            }
            navigateToEvent(state.yearId, state.tabNum, state.articleIndex, true);
            return;
        }

        if (window.location.hash) {
            handleDeepLink(true);
            return;
        }

        if (modalOverlay.classList.contains('active')) {
            closeModal(false);
        }
    }

    function bindEvents() {
        modalClose.addEventListener('click', function () { closeModal(false); });

        modalOverlay.addEventListener('click', function (e) {
            if (e.target === modalOverlay) closeModal(false);
        });

        tabButtons.forEach(function (button) {
            button.addEventListener('click', function () {
                const tabId = button.getAttribute('data-tab');
                tabButtons.forEach(function (btn) { btn.classList.remove('active'); });
                modalContent.querySelectorAll('.tab-content').forEach(function (content) {
                    content.classList.remove('active');
                    resetTabContent(content);
                });
                button.classList.add('active');
                const tab = document.getElementById(tabId);
                if (tab) tab.classList.add('active');
                modalHeader.style.paddingLeft = '20px';

                const activeTabMatch = tabId.match(/slide\d+-tab(\d+)/);
                const activeTabNum = activeTabMatch ? parseInt(activeTabMatch[1], 10) : 1;
                updateDeepLink(currentYearId, activeTabNum, 0);
                updatePageTitle(currentYearId, activeTabNum, 0);
            });
        });

        modalContent.addEventListener('click', function (event) {
            const moreButton = event.target.closest('.tab-more-button');
            if (moreButton) {
                const tabContent = moreButton.closest('.tab-content');
                const moreId = moreButton.getAttribute('data-more-id');
                const tabMatch = tabContent.id.match(/slide\d+-tab(\d+)/);
                const articleIndexMatch = moreId.match(/more(\d+)/);
                const tabNum = tabMatch ? parseInt(tabMatch[1], 10) : 1;
                const articleIndex = articleIndexMatch ? parseInt(articleIndexMatch[1], 10) : 1;
                const articleTitle = getArticleTitle(yearCache[currentYearId], tabNum, articleIndex);
                openArticleInModal(tabNum, articleIndex, articleTitle);
                updateDeepLink(currentYearId, tabNum, articleIndex);
                return;
            }

            const eventLink = event.target.closest('.event-link-btn');
            if (eventLink) {
                navigateToEvent(
                    eventLink.getAttribute('data-year'),
                    parseInt(eventLink.getAttribute('data-tab'), 10),
                    parseInt(eventLink.getAttribute('data-article'), 10)
                );
                return;
            }

            const backButton = event.target.closest('.tab-back-button');
            if (backButton) {
                const tabContent = backButton.closest('.tab-content');
                resetTabContent(tabContent);
                modalHeader.style.paddingLeft = '20px';
                const activeTabButton = Array.from(tabButtons).find(function (button) {
                    return button.classList.contains('active');
                });
                if (activeTabButton) {
                    const activeTabMatch = activeTabButton.getAttribute('data-tab').match(/slide\d+-tab(\d+)/);
                    const activeTabNum = activeTabMatch ? parseInt(activeTabMatch[1], 10) : 1;
                    updateDeepLink(currentYearId, activeTabNum, 0);
                    updatePageTitle(currentYearId, activeTabNum, 0);
                }
                return;
            }

            const card = event.target.closest('.photo-card');
            if (card && card.closest('.photo-gallery')) {
                const gallery = card.closest('.photo-gallery');
                const activeCard = gallery.querySelector('.photo-card.expanded');
                if (activeCard && activeCard !== card) activeCard.classList.remove('expanded');
                card.classList.toggle('expanded');
                document.body.classList.toggle('photo-modal-open', !!document.querySelector('.photo-card.expanded'));
            }
        });

        document.body.addEventListener('click', function (event) {
            if (event.target.closest('.photo-card') || event.target.closest('.photo-gallery')) return;
            const expandedCard = document.querySelector('.photo-card.expanded');
            if (expandedCard) {
                expandedCard.classList.remove('expanded');
                document.body.classList.remove('photo-modal-open');
            }
        });

        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape') return;
            const expandedCard = document.querySelector('.photo-card.expanded');
            if (expandedCard) {
                expandedCard.classList.remove('expanded');
                document.body.classList.remove('photo-modal-open');
                return;
            }
            if (figuresOverlay.classList.contains('active')) {
                closeFiguresOverlay();
                return;
            }
            if (modalOverlay.classList.contains('active')) closeModal();
        });

        searchInput.addEventListener('keydown', function (e) {
            if (e.key !== 'Enter') return;
            const tag = searchInput.value.trim();
            const slideIndex = Array.from(document.querySelectorAll('.swiper-slide'))
                .findIndex(function (slide) { return slide.getAttribute('data-tag') === tag; });
            if (slideIndex !== -1) {
                swiper.slideTo(slideIndex);
                searchInput.value = '';
            }
        });

        const mainBtn = document.getElementById('mainBtn');
        if (mainBtn) {
            mainBtn.addEventListener('click', function () {
                location.reload();
            });
        }

        const headingLink = document.querySelector('.section-heading__link');
        if (headingLink) {
            headingLink.addEventListener('click', function (event) {
                event.preventDefault();
                location.reload();
            });
        }

        if (figuresBtn) {
            figuresBtn.addEventListener('click', openFiguresOverlay);
        }
        if (figuresClose) {
            figuresClose.addEventListener('click', closeFiguresOverlay);
        }
        if (figuresOverlay) {
            figuresOverlay.addEventListener('click', function (e) {
                if (e.target === figuresOverlay) closeFiguresOverlay();
            });
        }
        if (figuresList) {
            figuresList.addEventListener('click', function (event) {
                if (event.target.closest('.figure-page-link')) return;

                const groupHeader = event.target.closest('.figure-group-header');
                if (groupHeader) {
                    groupHeader.closest('.figure-group').classList.toggle('expanded');
                    return;
                }

                const eventBtn = event.target.closest('.figure-event-btn');
                if (eventBtn) {
                    const year = eventBtn.getAttribute('data-year');
                    const tabNum = resolveTabNum(eventBtn.getAttribute('data-tab'));
                    const articleIndex = parseInt(eventBtn.getAttribute('data-article'), 10) || 0;
                    closeFiguresOverlay();
                    navigateToEvent(year, tabNum, articleIndex);
                }
            });
        }
    }

    async function loadFigures() {
        if (figuresData) return figuresData;
        try {
            const response = await fetch('/data/figures.json');
            figuresData = await response.json();
        } catch (error) {
            console.error('Не удалось загрузить data/figures.json', error);
            figuresData = [];
        }
        return figuresData;
    }

    function renderFigures(figures) {
        if (!figures.length) {
            figuresList.innerHTML = '<p>Список пока пуст.</p>';
            return;
        }

        figuresList.innerHTML = figures.map(function (figure) {
            const eventsHtml = figure.events.map(function (ev) {
                return '<button type="button" class="figure-event-btn"' +
                    ' data-year="' + escapeAttr(ev.year) + '"' +
                    ' data-tab="' + escapeAttr(ev.tab) + '"' +
                    ' data-article="' + ev.article + '">' +
                    '<span class="figure-event-year">' + escapeHtml(ev.year) + '</span>' +
                    escapeHtml(ev.title) +
                    '</button>';
            }).join('');

            const figureSlug = slugifyPathText(figure.figure);

            return (
                '<div class="figure-group">' +
                '<div class="figure-group-header">' +
                '<span class="figure-group-name">' + escapeHtml(figure.figure) + '</span>' +
                '<a class="figure-page-link" href="/cast/' + figureSlug + '/" target="_blank"' +
                ' rel="noopener noreferrer" title="Открыть страницу сюжетной линии">' +
                '<ion-icon name="open-outline"></ion-icon></a>' +
                '<ion-icon class="figure-chevron" name="chevron-down-outline"></ion-icon>' +
                '</div>' +
                '<div class="figure-events">' + eventsHtml + '</div>' +
                '</div>'
            );
        }).join('');
    }

    async function openFiguresOverlay() {
        const figures = await loadFigures();
        renderFigures(figures);
        figuresOverlay.classList.add('active');
        document.body.style.overflow = 'hidden';
    }

    function closeFiguresOverlay() {
        figuresOverlay.classList.remove('active');
        document.body.style.overflow = '';
    }

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function escapeAttr(text) {
        return escapeHtml(text).replace(/"/g, '&quot;');
    }
});

// Плашка под активной вкладкой окна года
(function () {
    const tabs = document.querySelector('.modal-tabs');
    if (!tabs) return;
    const pill = document.createElement('i');
    pill.className = 'tab-pill';
    pill.setAttribute('aria-hidden', 'true');
    tabs.append(pill);

    function move() {
        const active = tabs.querySelector('.tab-button.active');
        if (!active || !active.offsetWidth) return;
        pill.style.width = (active.offsetWidth - 12) + 'px';
        pill.style.height = (active.offsetHeight - 12) + 'px';
        pill.style.transform = 'translate(' + (active.offsetLeft + 6) + 'px,' + (active.offsetTop + 6) + 'px)';
        // add даже с тем же классом снова будит наблюдателя
        if (!tabs.classList.contains('has-pill')) tabs.classList.add('has-pill');
    }

    new MutationObserver(move).observe(tabs, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    new ResizeObserver(move).observe(tabs);
})();

// Открытая статья года: к соседнему событию по бледной стрелке у края или свайпом вбок
document.addEventListener('DOMContentLoaded', function () {
    const content = document.getElementById('modalContent');
    if (!content) return;
    const modal = content.closest('.modal');

    function neighbour(step) {
        const article = content.querySelector('.tab-content.active .tab-more-content.active');
        if (!article) return null;
        const buttons = Array.from(article.closest('.tab-content').querySelectorAll('.tab-more-button'));
        const at = buttons.findIndex(function (button) { return button.getAttribute('data-more-id') === article.id; });
        return at < 0 ? null : buttons[at + step] || null;
    }

    function open(step) {
        const button = neighbour(step);
        if (!button) return;
        button.click(); // тот же путь, что и нажатие на плитку: статья, адрес, заголовок
        content.scrollTop = 0;
    }

    const arrows = [[-1, 'prev', '‹', 'Предыдущее событие'], [1, 'next', '›', 'Следующее событие']].map(function (item) {
        const arrow = document.createElement('button');
        arrow.type = 'button';
        arrow.className = 'article-nav article-nav-' + item[1];
        arrow.textContent = item[2];
        arrow.setAttribute('aria-label', item[3]);
        arrow.hidden = true;
        arrow.addEventListener('click', function () { open(item[0]); });
        modal.append(arrow);
        return { element: arrow, step: item[0] };
    });

    new MutationObserver(function () {
        arrows.forEach(function (arrow) { arrow.element.hidden = !neighbour(arrow.step); });
    }).observe(content, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });

    let start = null;
    content.addEventListener('touchstart', function (event) {
        const touch = event.touches[0];
        start = event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
    }, { passive: true });
    content.addEventListener('touchend', function (event) {
        if (!start) return;
        const dx = event.changedTouches[0].clientX - start.x;
        const dy = event.changedTouches[0].clientY - start.y;
        start = null;
        // только явное движение вбок, чтобы не мешать прокрутке текста
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) open(dx < 0 ? 1 : -1);
    }, { passive: true });
});

// Поле года: только цифры, нужный год показывается сразу, и страница поднимается над клавиатурой
document.addEventListener('DOMContentLoaded', function () {
    const input = document.querySelector('.slide-search');
    if (!input) return;
    const slider = document.querySelector('.tranding-slider');
    let leaving = null;

    // страница проезжает вверх так, чтобы поле года оказалось над клавиатурой, а карточка над ним
    function lift() {
        if (!document.body.classList.contains('year-typing')) return;
        input.scrollIntoView({ block: 'end', behavior: 'smooth' });
    }

    input.addEventListener('input', function () {
        const year = input.value.replace(/\D/g, '').slice(0, 4);
        input.value = year;
        const swiper = slider.swiper;
        const at = swiper && year.length >= 3
            ? Array.from(swiper.slides).findIndex(function (slide) { return slide.getAttribute('data-tag') === year; })
            : -1;
        if (at >= 0) swiper.slideTo(at);
        // четыре цифры, а такого года на сайте нет
        input.classList.toggle('miss', year.length === 4 && at < 0);
    });
    input.addEventListener('keydown', function (event) {
        if (event.key === 'Enter') input.blur();
    });
    input.addEventListener('focus', function () {
        clearTimeout(leaving);
        if (!window.matchMedia('(max-width: 768px)').matches) return;
        document.body.classList.add('year-typing');
        // ждём, пока выедет клавиатура
        setTimeout(lift, 350);
    });
    window.addEventListener('resize', lift);
    input.addEventListener('blur', function () {
        // задержка, чтобы нажатие на стрелку рядом успело сработать до того, как страница вернётся
        leaving = setTimeout(function () {
            input.value = '';
            input.classList.remove('miss');
            if (!document.body.classList.contains('year-typing')) return;
            document.body.classList.remove('year-typing');
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }, 250);
    });
});
