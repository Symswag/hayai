// =====================================================================
// Icônes SVG (constantes, insérées via innerHTML).
// =====================================================================
'use strict';

const Icons = (() => {
    const svg = (path, attrs = '') => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" ${attrs}><path d="${path}"/></svg>`;

    const GEAR = 'M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.06-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.05-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.12.56-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.73 8.87c-.11.2-.06.47.12.61l2.03 1.58c-.04.3-.06.62-.06.94s.02.64.06.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .43-.17.47-.41l.36-2.54c.59-.24 1.12-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.11-.2.06-.47-.12-.61l-2.03-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z';

    /** Triangle d'avance rapide à coins arrondis, décalé de dx. */
    const arrow = (dx) => `M${1.5 + dx} 7.6Q${1.5 + dx} 6 ${2.9 + dx} 6.9L${9.2 + dx} 11.1Q${10.5 + dx} 12 ${9.2 + dx} 12.9`
        + `L${2.9 + dx} 17.1Q${1.5 + dx} 18 ${1.5 + dx} 16.4Z`;

    /**
     * Bouton du lecteur : le motif du logo Hayai (double flèche d'avance rapide et petit
     * engrenage). Le masque détoure l'engrenage autour de la seconde flèche. Tout est en
     * `fill` (pas de stroke) pour suivre les classes de couleur des lecteurs.
     */
    const HAYAI = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'
        + '<defs><mask id="cr-hayai-icon-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">'
        + '<rect width="24" height="24" fill="#fff"/>'
        + `<path d="${arrow(8)}" fill="#000" stroke="#000" stroke-width="3" stroke-linejoin="round"/></mask></defs>`
        + '<g transform="translate(0 2.5)">'
        + `<g mask="url(#cr-hayai-icon-cut)"><path transform="translate(12.5 0) scale(0.5)" d="${GEAR}"/></g>`
        + `<path d="${arrow(0)}"/><path d="${arrow(8)}"/></g></svg>`;

    return Object.freeze({
        hayai: HAYAI,
        clock: svg('M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z'),
        toStart: svg('M6 6h2v12H6zm3.5 6l8.5 6V6z'),
        toEnd: svg('M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z')
    });
})();
