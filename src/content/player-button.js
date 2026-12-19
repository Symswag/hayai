// =====================================================================
// Bouton Hayai (ouvre le menu) ajouté dans la barre de contrôles du lecteur.
// =====================================================================
'use strict';

const PlayerButton = (() => {
    let wrapper = null;

    function build() {
        const style = Platform.current.button;
        const button = el('button', {
            id: 'cr-skip-btn',
            type: 'button',
            title: I18n.t('extName'),
            // Mêmes classes que les boutons natifs du lecteur.
            class: style.className,
            svg: Icons.hayai
        });
        if (style.iconClassName) button.querySelector('svg').setAttribute('class', style.iconClassName);
        const block = (event) => { event.preventDefault(); event.stopPropagation(); };
        button.addEventListener('mousedown', block);
        button.addEventListener('click', (event) => {
            block(event);
            Menu.toggle();
        });
        wrapper = el('div', { class: `${style.wrapperClassName} cr-btn-wrapper`.trim() },
            el('div', { class: style.innerClassName }, button));
    }

    return {
        get element() { return wrapper; },

        /** Insère le bouton dans la barre de contrôles (si absent et si elle est affichée). */
        mount(container) {
            if (wrapper?.isConnected) return;
            if (!wrapper) build();
            Platform.current.mountButton(wrapper, container);
        },

        unmount() {
            wrapper?.remove();
        }
    };
})();
