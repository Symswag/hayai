// =====================================================================
// Éditeur des raccourcis clavier du popup.
// Travaille sur un brouillon ; la sauvegarde est faite par popup.js.
//   - clic sur une touche puis appui : assigne la touche
//   - Échap : annule, Retour arrière / Suppr : désassigne
// =====================================================================
'use strict';

const HotkeyEditor = (() => {
    let container = null;
    let draft = null;
    /** Capture en cours : { button, assign(code) } ou null. */
    let capture = null;

    function stopCapture() {
        if (!capture) return;
        capture.button.classList.remove('cr-capturing');
        capture.button.textContent = I18n.formatKey(capture.currentKey());
        capture = null;
    }

    function startCapture(button, currentKey, assign) {
        stopCapture();
        capture = { button, currentKey, assign };
        button.classList.add('cr-capturing');
        button.textContent = I18n.t('pressKey');
    }

    function onKeyDown(event) {
        if (!capture) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.code === 'Escape') {
            stopCapture();
            return;
        }
        const code = ['Backspace', 'Delete'].includes(event.code) ? CR.UNASSIGNED : event.code;
        capture.assign(code);
        stopCapture();
    }

    function keyButton(getKey, setKey) {
        const button = el('button', {
            type: 'button',
            class: 'cr-btn-time cr-hk-btn',
            title: I18n.t('editKey'),
            text: I18n.formatKey(getKey())
        });
        button.addEventListener('click', () => {
            if (capture?.button === button) stopCapture();
            else startCapture(button, getKey, setKey);
        });
        return button;
    }

    function renderSingleActions() {
        return el('div', { class: 'cr-section' }, CR.SINGLE_HOTKEY_ACTIONS.map((action) => el('div', { class: 'cr-hk-row' },
            el('span', { class: 'cr-hk-label', text: I18n.t(`hk_${action}`) }),
            keyButton(() => draft[action].key, (code) => { draft[action].key = code; })
        )));
    }

    function renderSeekAction(action) {
        const entries = draft[action];
        const header = el('div', { class: 'cr-hk-header' },
            el('span', { class: 'cr-hk-label', text: I18n.t(`hk_${action}`) }),
            el('button', {
                type: 'button',
                class: 'cr-icon-btn cr-hk-add',
                title: I18n.t('add'),
                text: '+',
                onClick: () => {
                    entries.push({ key: CR.UNASSIGNED, time: 10 });
                    render();
                }
            })
        );

        const rows = entries.map((entry, index) => el('div', { class: 'cr-hk-row' },
            el('label', { class: 'cr-number-field cr-hk-time', title: I18n.t('durationSeconds') },
                el('input', {
                    type: 'text',
                    placeholder: '00:10.00',
                    autocomplete: 'off',
                    spellcheck: false,
                    value: Time.format(entry.time),
                    // Sélectionne toute la valeur à l'entrée dans le champ, pour la remplacer d'un coup.
                    // Au clic, le mousedown placerait le curseur et effacerait la sélection :
                    // on l'annule tant que le champ n'a pas le focus.
                    onMouseDown: (event) => {
                        if (document.activeElement === event.target) return;
                        event.preventDefault();
                        event.target.focus();
                    },
                    onFocus: (event) => event.target.select(),
                    onChange: (event) => {
                        // "04:28.72", "1:30", "85" ou "0,05" : une saisie invalide garde l'ancienne valeur.
                        const parsed = Time.parse(event.target.value);
                        if (Number.isFinite(parsed)) entry.time = Settings.normalizeSeekTime(parsed);
                        event.target.value = Time.format(entry.time);
                    }
                })
            ),
            el('div', { class: 'cr-hk-actions' },
                keyButton(() => entry.key, (code) => { entry.key = code; }),
                el('button', {
                    type: 'button',
                    class: 'cr-icon-btn cr-hk-delete',
                    title: I18n.t('delete'),
                    text: '✖',
                    onClick: () => {
                        entries.splice(index, 1);
                        render();
                    }
                })
            )
        ));

        return el('div', { class: 'cr-section' }, header, rows);
    }

    function render() {
        stopCapture();
        container.replaceChildren(
            renderSingleActions(),
            ...CR.SEEK_HOTKEY_ACTIONS.map(renderSeekAction),
            el('p', { class: 'cr-hint', text: I18n.t('hotkeysHint') })
        );
    }

    return {
        mount(target, hotkeys) {
            container = target;
            draft = hotkeys;
            window.addEventListener('keydown', onKeyDown, true);
            render();
        },

        /** Brouillon actuel (à passer à Settings.save). */
        value() {
            stopCapture();
            return draft;
        }
    };
})();
