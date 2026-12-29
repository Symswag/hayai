// =====================================================================
// Menu affiché dans le lecteur : types de skip actifs, ajout d'un
// segment, liste des segments de l'épisode et état de la synchro.
// =====================================================================
'use strict';

const Menu = (() => {
    /** Durée pendant laquelle les valeurs pré-remplies sont conservées. */
    const AUTOFILL_MEMORY_MS = 120000;
    const TRANSIENT_STATUS_MS = 3000;

    const STATUS_MESSAGES = {
        checking: { key: 'cloudCheck' },
        sending: { key: 'cloudSend' },
        deleting: { key: 'cloudDel' },
        synced: { key: 'cloudSyncOk', transient: true },
        upToDate: { key: 'cloudOk', transient: true },
        error: { key: 'errConn' },
        disabled: { key: 'cloudDisabled' }
    };

    const TEMPLATE = `
        <div class="cr-menu-header">
            <h3>⚙️ <span data-i18n="extName"></span></h3>
            <button class="cr-icon-btn cr-close" data-ref="close" data-i18n-title="close">
                <span class="cr-close-x">✖</span>
                <svg class="cr-close-ring" viewBox="0 0 24 24" aria-hidden="true">
                    <circle class="cr-close-ring-bg" cx="12" cy="12" r="9" pathLength="100"></circle>
                    <circle class="cr-close-ring-progress" cx="12" cy="12" r="9" pathLength="100"></circle>
                </svg>
            </button>
        </div>

        <div class="cr-section-title" data-i18n="autoSkip"></div>
        <div class="cr-types-grid" data-ref="types"></div>

        <hr class="cr-separator">

        <div class="cr-row">
            <label for="cr-type-sel" data-i18n="type"></label>
            <select id="cr-type-sel" data-ref="type"></select>
        </div>

        <div class="cr-row">
            <label for="cr-start-in" data-i18n="start"></label>
            <div class="cr-input-group">
                <input type="text" id="cr-start-in" data-ref="start" placeholder="00:00.00" autocomplete="off">
                <button class="cr-btn-time" data-ref="startNow" data-i18n-title="currTime"></button>
                <button class="cr-btn-time" data-ref="startZero" data-i18n-title="zeroTime"></button>
            </div>
        </div>

        <div class="cr-row">
            <label for="cr-end-in" data-i18n="end"></label>
            <div class="cr-input-group">
                <input type="text" id="cr-end-in" data-ref="end" placeholder="01:30.00" autocomplete="off">
                <button class="cr-btn-time" data-ref="endNow" data-i18n-title="currTime"></button>
                <button class="cr-btn-time" data-ref="endMax" data-i18n-title="maxTime"></button>
            </div>
        </div>

        <button class="cr-btn-save" data-ref="save" data-i18n="saveBtn"></button>
        <div class="cr-saved-list">
            <div class="cr-saved-title" data-i18n="savedList"></div>
            <div data-ref="list"></div>
        </div>
        <div class="cr-sync-status" data-ref="status" aria-live="polite"></div>
    `;

    let panel = null;
    let refs = {};
    let autoFillExpiresAt = 0;
    let statusTimer = null;
    let autoCloseTimer = null;
    /** Élément focalisé avant l'entrée dans le menu (en général le lecteur), ou null. */
    let previousFocus = null;

    const typeLabel = (type) => I18n.t(`type_${type}`);

    // ------------------------------------------------------------------
    // Construction
    // ------------------------------------------------------------------
    function build() {
        panel = el('div', { id: 'cr-skip-menu', class: 'cr-panel' });
        panel.innerHTML = TEMPLATE;
        I18n.translate(panel);
        refs = Object.fromEntries(
            [...panel.querySelectorAll('[data-ref]')].map((node) => [node.dataset.ref, node])
        );

        refs.startNow.innerHTML = Icons.clock;
        refs.endNow.innerHTML = Icons.clock;
        refs.startZero.innerHTML = Icons.toStart;
        refs.endMax.innerHTML = Icons.toEnd;

        for (const type of CR.SEGMENT_TYPES) {
            refs.type.append(el('option', { value: type, text: typeLabel(type) }));
            refs.types.append(el('label', {},
                el('input', { type: 'checkbox', value: type, onChange: onSkipTypeToggled }),
                ` ${typeLabel(type)}`
            ));
        }
        syncSkipTypeCheckboxes();

        // Empêche le lecteur d'interpréter les clics dans le menu (pause, etc.).
        const stop = (event) => event.stopPropagation();
        panel.addEventListener('mousedown', stop);
        panel.addEventListener('click', stop);

        // Survoler ou utiliser le menu annule sa fermeture automatique.
        panel.addEventListener('mouseenter', cancelAutoClose);
        panel.addEventListener('focusin', cancelAutoClose);

        // Un clic dans le menu ne doit pas garder le focus : les raccourcis ne marcheraient plus.
        panel.addEventListener('focusin', (event) => {
            if (!panel.contains(event.relatedTarget)) previousFocus = event.relatedTarget;
        });
        panel.addEventListener('click', (event) => {
            if (event.target !== refs.type) releasePointerFocus();
        });
        // Liste des types : Chrome la dit :focus-visible même après un clic, on suit donc la souris.
        let typePickedByPointer = false;
        refs.type.addEventListener('pointerdown', () => { typePickedByPointer = true; });
        refs.type.addEventListener('blur', () => { typePickedByPointer = false; });
        refs.type.addEventListener('change', () => { if (typePickedByPointer) releaseFocus(); });

        refs.close.addEventListener('click', () => Menu.close());
        refs.type.addEventListener('change', fillDefaultEnd);
        refs.startNow.addEventListener('click', () => {
            const video = Player.video;
            if (!video) return;
            refs.start.value = Time.format(video.currentTime);
            fillDefaultEnd();
        });
        refs.startZero.addEventListener('click', () => { refs.start.value = Time.format(0); });
        refs.endNow.addEventListener('click', () => {
            if (Player.video) refs.end.value = Time.format(Player.video.currentTime);
        });
        refs.endMax.addEventListener('click', () => {
            const duration = Player.video?.duration;
            if (Number.isFinite(duration)) refs.end.value = Time.format(duration);
        });
        refs.save.addEventListener('click', saveFromForm);
    }

    function onSkipTypeToggled(event) {
        const skipTypes = Settings.get('skipTypes');
        skipTypes[event.target.value] = event.target.checked;
        Settings.save({ skipTypes });
    }

    function syncSkipTypeCheckboxes() {
        if (!panel) return;
        const skipTypes = Settings.get('skipTypes');
        refs.types.querySelectorAll('input').forEach((input) => {
            input.checked = skipTypes[input.value];
        });
    }

    // ------------------------------------------------------------------
    // Focus
    // ------------------------------------------------------------------
    /** Rend le focus à l'élément qui l'avait avant le menu. Sans effet s'il est déjà ailleurs. */
    function releaseFocus() {
        const active = document.activeElement;
        // `body` : l'élément focalisé vient d'être retiré (suppression d'un segment).
        if (active && active !== document.body && !panel.contains(active)) return;
        const target = previousFocus;
        previousFocus = null;
        if (panel.contains(active)) active.blur();
        if (target?.isConnected) target.focus({ preventScroll: true });
    }

    /** Après un clic : garde le focus d'un champ de texte et celui de la navigation au clavier. */
    function releasePointerFocus() {
        const active = document.activeElement;
        if (panel.contains(active) && active.matches(':focus-visible')) return;
        releaseFocus();
    }

    // ------------------------------------------------------------------
    // Fermeture automatique (après un ajout rapide)
    // ------------------------------------------------------------------
    function cancelAutoClose() {
        clearTimeout(autoCloseTimer);
        autoCloseTimer = null;
        refs.close?.classList.remove('cr-autoclosing');
    }

    /** Remplace la croix par un anneau qui se vide pendant `seconds`. */
    function startCloseRing(seconds) {
        refs.close.style.setProperty('--cr-autoclose-duration', `${seconds}s`);
        refs.close.classList.remove('cr-autoclosing');
        void refs.close.offsetWidth; // Reflow : relance l'animation depuis le début.
        refs.close.classList.add('cr-autoclosing');
    }

    function scheduleAutoClose() {
        cancelAutoClose();
        const seconds = Settings.get('menuAutoCloseSec');
        startCloseRing(seconds);
        autoCloseTimer = setTimeout(() => {
            autoCloseTimer = null;
            Menu.close();
            if (Settings.get('menuAutoCloseResume')) Player.resume();
        }, seconds * 1000);
    }

    // ------------------------------------------------------------------
    // Formulaire
    // ------------------------------------------------------------------
    /** Fin par défaut selon le type choisi et le début saisi (vide si incalculable). */
    function fillDefaultEnd() {
        const end = SegmentLogic.defaultEnd(
            refs.type.value, Time.parse(refs.start.value), Player.video?.duration
        );
        refs.end.value = Number.isFinite(end) ? Time.format(end) : '';
    }

    function prefill(type) {
        const video = Player.video;
        if (!video) return;
        refs.type.value = type;
        refs.start.value = Time.format(video.currentTime);
        fillDefaultEnd();
        autoFillExpiresAt = Date.now() + AUTOFILL_MEMORY_MS;
    }

    function clearForm() {
        refs.start.value = '';
        refs.end.value = '';
        autoFillExpiresAt = 0;
    }

    function saveSegment(type, start, end) {
        const episodeId = Session.episodeId;
        if (!episodeId) return;

        if (!Number.isFinite(start) || !Number.isFinite(end)) {
            Menu.setStatus('errInvalidTime');
            return;
        }
        start = Time.round(start);
        end = Time.round(end);
        const duration = Player.video?.duration;
        if (Number.isFinite(duration)) end = Math.min(end, duration);
        if (end <= start) {
            Menu.setStatus('errEndBeforeStart');
            return;
        }

        clearForm();
        SegmentStore.set(episodeId, type, { start, end });
    }

    function saveFromForm() {
        saveSegment(refs.type.value, Time.parse(refs.start.value), Time.parse(refs.end.value));
    }

    // ------------------------------------------------------------------
    // API publique
    // ------------------------------------------------------------------
    return {
        /** Insère le menu dans le conteneur du lecteur (si absent). */
        mount(container) {
            if (panel?.isConnected) return;
            if (!panel) build();
            container.append(panel);
            Menu.renderSavedList();
        },

        /** Ferme et retire le menu (plateforme désactivée). */
        unmount() {
            if (!panel) return;
            Menu.close();
            panel.remove();
        },

        get element() { return panel; },

        isOpen() {
            return Boolean(panel?.classList.contains('cr-open'));
        },

        open() {
            if (!panel) return;
            cancelAutoClose();
            panel.classList.add('cr-open');
            const video = Player.video;
            if (video && Date.now() > autoFillExpiresAt) {
                prefill(SegmentLogic.guessType(video.currentTime, video.duration));
            }
        },

        close() {
            cancelAutoClose();
            if (!panel) return;
            releaseFocus();
            panel.classList.remove('cr-open');
        },

        toggle() {
            if (Menu.isOpen()) Menu.close();
            else Menu.open();
        },

        /**
         * Ajoute directement un segment à partir du temps courant, avec la fin par
         * défaut de son type.
         * Le menu s'ouvre pour montrer le résultat, puis se referme seul après le délai
         * réglé, sauf s'il était déjà ouvert ou si la souris passe dessus. À cette
         * fermeture automatique, la lecture reprend si l'épisode est en pause (réglable).
         */
        quickAdd(type) {
            const video = Player.video;
            if (!panel || !video) return;
            const wasOpen = Menu.isOpen() && !autoCloseTimer;
            panel.classList.add('cr-open');
            if (!wasOpen && !panel.matches(':hover')) scheduleAutoClose();
            const start = video.currentTime;
            saveSegment(type, start, SegmentLogic.defaultEnd(type, start, video.duration));
        },

        /** Oublie le pré-remplissage (changement d'épisode). */
        resetAutofill() {
            autoFillExpiresAt = 0;
        },

        renderSavedList() {
            if (!panel) return;
            const segments = SegmentStore.get(Session.episodeId);
            const types = CR.SEGMENT_TYPES.filter((type) => segments[type]);

            if (!types.length) {
                refs.list.replaceChildren(el('div', { class: 'cr-empty', text: I18n.t('emptyList') }));
                return;
            }
            refs.list.replaceChildren(...types.map((type) => el('div', { class: 'cr-saved-item' },
                el('span', {},
                    el('b', { class: `cr-type-${type}`, text: typeLabel(type).toUpperCase() }),
                    ` ${Time.format(segments[type].start)} - ${Time.format(segments[type].end)}`
                ),
                el('button', {
                    title: I18n.t('delete'),
                    text: '✖',
                    onClick: () => SegmentStore.remove(Session.episodeId, type)
                })
            )));
        },

        syncSkipTypeCheckboxes,

        /** Affiche un message d'état (clé i18n ou statut du SegmentStore). */
        setStatus(statusOrKey) {
            if (!panel) return;
            const { key, transient } = STATUS_MESSAGES[statusOrKey] || { key: statusOrKey, transient: true };
            clearTimeout(statusTimer);
            refs.status.textContent = I18n.t(key);
            if (transient) {
                statusTimer = setTimeout(() => { refs.status.textContent = ''; }, TRANSIENT_STATUS_MS);
            }
        }
    };
})();
